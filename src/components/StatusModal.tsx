import { CheckCircle2, Cloud, Database, Loader2, RefreshCw, Shield, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { notify } from '../lib/ui';
import { api } from '../lib/api';
import { formatRelativeTime } from '../lib/mrkdwn';
import type { ArchiveStatus, SyncSummary } from '../types';

interface StatusModalProps {
  open: boolean;
  status: ArchiveStatus | null;
  onClose: () => void;
  onFailed: () => void;
  onSynced: () => void;
  onDemoCleared: () => void;
}

export function StatusModal({
  open,
  status,
  onClose,
  onFailed,
  onSynced,
  onDemoCleared,
}: StatusModalProps) {
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [syncResult, setSyncResult] = useState<SyncSummary | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [clearedMsg, setClearedMsg] = useState(false);

  if (!open) return null;

  const isDemo = status?.mode === 'demo';

  const handleSync = async () => {
    setSyncing(true);
    setSyncError(null);
    setSyncResult(null);
    setClearedMsg(false);
    try {
      const res = await api.triggerSync(90);
      setSyncResult(res.summary);
      notify(res.summary.errors.length ? 'Sync completed with errors' : 'Sync finished');
      await onSynced();
    } catch (err) {
      onFailed();
      notify('Sync failed. Check Storage & Sync.');
      setSyncError(err instanceof Error ? err.message : 'Sync failed');
    } finally {
      setSyncing(false);
    }
  };

  const handleClearDemo = async () => {
    setClearing(true);
    setSyncError(null);
    setSyncResult(null);
    try {
      await api.clearDemoData();
      setConfirmClear(false);
      setClearedMsg(true);
      onDemoCleared();
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : 'Failed to remove demo data');
    } finally {
      setClearing(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-label="Storage and sync"
        className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-2xl dark:border-zinc-700 dark:bg-[#1F2227]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-zinc-700">
          <div className="flex items-center gap-2">
            <Database className="h-4.5 w-4.5 text-[#1264A3] dark:text-sky-400" />
            <h3 className="text-[15.5px] font-bold text-slate-900 dark:text-white">
              Storage &amp; Sync Status
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          {/* Counts grid */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {[
              { label: 'Channels', value: status?.counts.channels ?? 0 },
              { label: 'Messages', value: status?.counts.messages ?? 0 },
              { label: 'Users', value: status?.counts.users ?? 0 },
              { label: 'Files', value: status?.counts.files ?? 0 },
            ].map((item) => (
              <div
                key={item.label}
                className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-zinc-700 dark:bg-zinc-800/60"
              >
                <div className="text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-zinc-400">
                  {item.label}
                </div>
                <div className="mt-0.5 text-[20px] font-bold text-slate-900 tabular-nums dark:text-white">
                  {item.value.toLocaleString()}
                </div>
              </div>
            ))}
          </div>

          {/* Health checklist */}
          <div className="divide-y divide-slate-100 rounded-lg border border-slate-200 dark:divide-zinc-700/70 dark:border-zinc-700">
            <div className="flex items-center justify-between px-3.5 py-2.5 text-[13px]">
              <span className="flex items-center gap-2 text-slate-700 dark:text-zinc-300">
                <Database className="h-4 w-4 text-emerald-500" />
                Cloudflare D1 Database (with FTS5)
              </span>
              <span className="font-semibold text-emerald-600 dark:text-emerald-400">Active</span>
            </div>
            <div className="flex items-center justify-between px-3.5 py-2.5 text-[13px]">
              <span className="flex items-center gap-2 text-slate-700 dark:text-zinc-300">
                <Cloud className="h-4 w-4 text-sky-500" />
                Cloudflare R2 (Raw events &amp; files)
              </span>
              <span
                className={`font-semibold ${
                  status?.r2Enabled
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-amber-600 dark:text-amber-400'
                }`}
              >
                {status?.r2Enabled ? 'Enabled' : 'Optional (off)'}
              </span>
            </div>
            <div className="flex items-center justify-between px-3.5 py-2.5 text-[13px]">
              <span className="flex items-center gap-2 text-slate-700 dark:text-zinc-300">
                <Shield className="h-4 w-4 text-violet-500" />
                Slack App Secrets
              </span>
              <span
                className={`font-semibold ${
                  status?.slackConfigured
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-slate-500 dark:text-zinc-400'
                }`}
              >
                {status?.slackConfigured ? 'Configured' : 'Not set'}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap justify-between gap-2 text-[12px] text-slate-500 dark:text-zinc-400">
            <span>
              Last backfill: {status?.lastSyncAt ? formatRelativeTime(status.lastSyncAt) : 'never'}
            </span>
            <span>
              Last live event:{' '}
              {status?.lastEventAt ? formatRelativeTime(status.lastEventAt) : 'none yet'}
            </span>
          </div>

          {syncError && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[13px] text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
              {syncError}
            </div>
          )}

          {syncResult && (
            <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-[13px] text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                Synced {syncResult.channelsSynced} channels, {syncResult.messagesSynced} messages,
                and {syncResult.repliesSynced} thread replies.
                {!syncResult.channelsSynced && (
                  <p>
                    Invite the bot to a channel in Slack or open Settings → Slack to join public
                    channels.
                  </p>
                )}
                {syncResult.errors.map((msg, i) => (
                  <p className="text-rose-700 dark:text-rose-300" key={i}>
                    {msg}
                  </p>
                ))}
              </div>
            </div>
          )}

          {clearedMsg && (
            <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-[13px] text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <div>Demo seed data removed. Ready to sync your real Slack workspace!</div>
            </div>
          )}

          {isDemo && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-[12.5px] text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
              <span>Sample preview data is loaded. Clear it before syncing real channels.</span>
              {!confirmClear ? (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-amber-300 bg-white px-2.5 py-1 text-[12px] font-semibold text-amber-900 transition-colors hover:bg-amber-100 dark:border-amber-700/70 dark:bg-amber-900/40 dark:text-amber-100 dark:hover:bg-amber-900/70"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Remove Demo Data
                </button>
              ) : (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    disabled={clearing}
                    className="cursor-pointer rounded-md border border-amber-300 px-2 py-1 text-[12px] font-medium hover:bg-amber-100 dark:border-amber-700/70 dark:hover:bg-amber-900/50"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleClearDemo}
                    disabled={clearing}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-md bg-rose-600 px-2.5 py-1 text-[12px] font-semibold text-white transition-colors hover:bg-rose-700 disabled:opacity-60"
                  >
                    {clearing && <Loader2 className="h-3 w-3 animate-spin" />}
                    Confirm Remove
                  </button>
                </div>
              )}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="cursor-pointer rounded-lg border border-slate-200 px-3.5 py-2 text-[13px] font-medium text-slate-700 hover:bg-slate-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              Close
            </button>
            <button
              type="button"
              onClick={handleSync}
              disabled={syncing || isDemo || !status?.slackConfigured}
              className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-[#1264A3] px-4 py-2 text-[13px] font-semibold text-white transition-colors hover:bg-[#0f5285] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {syncing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              Sync Last 90 Days
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
