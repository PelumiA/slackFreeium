import { useEffect, useRef, useState } from 'react';
import { Cloud, Copy, ExternalLink, Globe, KeyRound, Wrench, X } from 'lucide-react';
import { api } from '../lib/api';
import { copy, Toast } from '../lib/ui';
import { formatBytes, formatRelativeTime } from '../lib/mrkdwn';
import type { ArchiveStatus } from '../types';

function Command({ task }: { task: string }) {
  const [label, setLabel] = useState('Copy');
  const command = 'npm run setup:' + task;
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2 rounded-md bg-slate-100 px-3 py-2 dark:bg-zinc-800">
      <code className="mr-auto text-xs">{command}</code>
      <button
        className="flex cursor-pointer items-center gap-1 text-xs font-semibold"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(command);
            setLabel('Copied');
          } catch {
            setLabel('Select text to copy');
          }
        }}
      >
        <Copy size={13} />
        {label}
      </button>
      {task !== 'local' && (
        <a
          className="flex items-center gap-1 text-xs font-semibold text-[#1264A3] dark:text-sky-400"
          href={'http://127.0.0.1:47831/' + task}
          target="_blank"
          rel="noreferrer"
        >
          Run locally <ExternalLink size={13} />
        </a>
      )}
    </div>
  );
}

export type Tab = 'General' | 'Slack' | 'Storage & Sync' | 'Domain';
export interface SlackChannel {
  id: string;
  name: string;
  member: boolean;
  private: boolean;
}
interface Props {
  status: ArchiveStatus;
  onClose: () => void;
  initial: Tab;
  onSync: () => void;
  refresh: () => Promise<void>;
  name: string;
  setName: (name: string) => void;
  compact: boolean;
  setCompact: (v: boolean) => void;
  dark: boolean;
  setDark: (v: boolean) => void;
  hour12: boolean;
  setHour12: (v: boolean) => void;
  available: SlackChannel[];
  setAvailable: (list: SlackChannel[]) => void;
}
export function Settings({
  status,
  onClose,
  initial,
  onSync,
  refresh,
  name,
  setName,
  compact,
  setCompact,
  dark,
  setDark,
  hour12,
  setHour12,
  available,
  setAvailable,
}: Props) {
  const [tab, setTab] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState('');
  const [filter, setFilter] = useState('');
  const [confirm, setConfirm] = useState<SlackChannel[]>([]);
  const webhook = location.origin + '/api/slack/events';
  const allowed = (id: string) => !status.allowlist.length || status.allowlist.includes(id);
  const eligible = available.filter((c) => !c.member && !c.private && allowed(c.id));
  async function perform(task: () => Promise<string>) {
    setBusy(true);
    setResult('');
    try {
      setResult(await task());
    } catch (e) {
      setResult(e instanceof Error ? e.message : 'Request failed');
    } finally {
      setBusy(false);
    }
  }
  async function load() {
    const data = await api.manage<{ channels: SlackChannel[] }>('channels');
    setAvailable(data.channels);
    return data.channels.filter((c) => c.member).length + ' joined channels';
  }
  async function join() {
    const list = confirm;
    setConfirm([]);
    let joined = 0,
      failure = '';
    for (const channel of list) {
      setResult('Joining #' + channel.name + ' (' + (joined + 1) + ' of ' + list.length + ')');
      try {
        await api.manage('join', { id: channel.id });
        joined++;
      } catch (e) {
        failure = e instanceof Error ? e.message : 'Join failed';
        break;
      }
    }
    await load();
    return (
      'Joined ' +
      joined +
      ' of ' +
      list.length +
      '. ' +
      (failure || 'Run a sync to import history.')
    );
  }
  useEffect(() => {
    if (tab === 'Slack' && status.authEnabled && status.slackConfigured && !available.length)
      void perform(load);
  }, [tab, status.authEnabled, status.slackConfigured]);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-labelledby="settings-title"
      onCancel={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className="m-auto max-h-[90dvh] w-[min(34rem,94vw)] rounded-xl bg-white text-[13px] leading-5 text-slate-700 shadow-xl backdrop:bg-black/50 dark:bg-[#1F2227] dark:text-zinc-200"
    >
      <div>
        <header className="flex items-center gap-2 border-b border-slate-200 px-5 py-4 dark:border-zinc-700">
          <Wrench size={17} className="text-[#1264A3] dark:text-sky-400" />
          <h2 id="settings-title" className="mr-auto text-base font-bold">
            Settings
          </h2>
          <button aria-label="Close settings" className="cursor-pointer p-1" onClick={onClose}>
            <X size={18} />
          </button>
        </header>
        <Toast />
        <nav className="flex flex-wrap gap-1 border-b border-slate-200 px-3 py-2 dark:border-zinc-700">
          {(['General', 'Slack', 'Storage & Sync', 'Domain'] as Tab[]).map((t) => (
            <button
              key={t}
              aria-pressed={tab === t}
              className={
                'rounded-md px-2.5 py-2 font-semibold ' +
                (tab === t
                  ? 'bg-sky-50 text-sky-800 dark:bg-sky-950 dark:text-sky-200'
                  : 'hover:bg-slate-100 dark:hover:bg-zinc-800')
              }
              onClick={() => {
                setTab(t);
                setConfirm([]);
              }}
            >
              {t}
            </button>
          ))}
        </nav>
        <div className="space-y-5 p-5">
          {tab === 'General' ? (
            <>
              <label className="block font-semibold">
                Workspace display name
                <input
                  className="field mt-1 w-full"
                  placeholder={status.workspaceName}
                  maxLength={60}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </label>
              <label className="flex justify-between">
                Appearance
                <select
                  className="field"
                  value={dark ? 'dark' : 'light'}
                  onChange={(e) => setDark(e.target.value === 'dark')}
                >
                  <option value="light">Light</option>
                  <option value="dark">Dark</option>
                </select>
              </label>
              <label className="flex justify-between">
                Message spacing
                <select
                  className="field"
                  value={compact ? 'compact' : 'roomy'}
                  onChange={(e) => setCompact(e.target.value === 'compact')}
                >
                  <option value="roomy">Comfortable</option>
                  <option value="compact">Compact</option>
                </select>
              </label>
              <label className="flex justify-between">
                Time format
                <select
                  className="field"
                  value={hour12 ? '12' : '24'}
                  onChange={(e) => setHour12(e.target.value === '12')}
                >
                  <option value="12">12-hour</option>
                  <option value="24">24-hour</option>
                </select>
              </label>
              <p className="text-xs opacity-75">
                Preferences, pins and reading positions are saved in this browser.
              </p>
            </>
          ) : (
            <>
              {tab === 'Slack' && (
                <section className="space-y-3">
                  <h3 className="font-bold">
                    {status.slackConfigured
                      ? 'Slack credentials configured'
                      : 'Slack credentials missing'}
                  </h3>
                  <p>
                    Last message event ·{' '}
                    {status.lastEventAt ? formatRelativeTime(status.lastEventAt) : 'None received'}
                  </p>
                  {!status.authEnabled ? (
                    <p>
                      Set an archive password and sign in to manage Slack here. You can also run{' '}
                      <code>npm run join:all</code> locally.
                    </p>
                  ) : (
                    <fieldset aria-busy={busy} disabled={busy} className="space-y-3">
                      <div className="flex flex-wrap gap-2">
                        <button
                          className="action"
                          onClick={() =>
                            perform(
                              async () =>
                                'Token verified for ' +
                                (await api.manage<{ team: string }>('test')).team,
                            )
                          }
                        >
                          Test bot token
                        </button>
                        <button className="action" onClick={() => perform(load)}>
                          Refresh channels
                        </button>
                        {!!eligible.length && (
                          <button className="action" onClick={() => setConfirm(eligible)}>
                            Join all public ({eligible.length})
                          </button>
                        )}
                      </div>
                      {busy && !result && <p role="status">Contacting Slack...</p>}
                      {result && (
                        <p role="status" className="break-words">
                          {result}
                        </p>
                      )}
                      {confirm.length > 0 ? (
                        <div className="rounded-md bg-amber-50 p-3 text-amber-950">
                          <p>
                            The bot will join {confirm.length} public channel(s) and can archive
                            their messages. Private channels require an invitation.
                          </p>
                          <p className="my-2 max-h-24 overflow-auto">
                            {confirm.map((c) => '#' + c.name).join(', ')}
                          </p>
                          <button className="action" onClick={() => perform(join)}>
                            Confirm join
                          </button>{' '}
                          <button onClick={() => setConfirm([])}>Cancel</button>
                        </div>
                      ) : (
                        !!available.length && (
                          <>
                            <input
                              className="field w-full"
                              value={filter}
                              onChange={(e) => setFilter(e.target.value)}
                              placeholder="Filter channels"
                              aria-label="Filter channels"
                            />
                            <div className="max-h-48 overflow-y-auto">
                              {available
                                .filter((c) => c.name.includes(filter.toLowerCase()))
                                .map((c) => {
                                  const paused = status.paused.includes(c.id);
                                  return (
                                    <div
                                      key={c.id}
                                      className="flex items-center justify-between gap-3 py-1"
                                    >
                                      <span className="truncate">#{c.name}</span>
                                      {!allowed(c.id) ? (
                                        'Excluded'
                                      ) : !c.member && c.private ? (
                                        'Invite in Slack'
                                      ) : !c.member ? (
                                        <button className="action" onClick={() => setConfirm([c])}>
                                          Join
                                        </button>
                                      ) : (
                                        <button
                                          className="action"
                                          onClick={() =>
                                            perform(async () => {
                                              await api.manage('pause', {
                                                id: c.id,
                                                paused: !paused,
                                              });
                                              await refresh();
                                              return (paused ? 'Resumed #' : 'Paused #') + c.name;
                                            })
                                          }
                                        >
                                          {paused ? 'Resume' : 'Pause'}
                                        </button>
                                      )}
                                    </div>
                                  );
                                })}
                            </div>
                            <p className="text-xs">
                              Pausing stops new imports and keeps existing history. Resuming allows
                              backfills. Private channels need an invitation.
                            </p>
                          </>
                        )
                      )}
                    </fieldset>
                  )}
                </section>
              )}
              {tab === 'Storage & Sync' && (
                <section className="space-y-3">
                  <h3 className="font-bold">Storage usage</h3>
                  <p>
                    {formatBytes(status.databaseBytes)} in D1 · {formatBytes(status.fileBytes)} of
                    indexed files
                  </p>
                  <p>
                    Last successful sync ·{' '}
                    {status.lastSyncAt ? formatRelativeTime(status.lastSyncAt) : 'None yet'}
                  </p>
                  <button className="action" onClick={onSync}>
                    Open sync controls
                  </button>
                  <h3 className="font-bold">Recent syncs</h3>
                  {!status.history.length && <p>No runs recorded yet.</p>}
                  {status.history.map((h, i) => (
                    <div key={i} className="flex flex-wrap justify-between gap-1 text-xs">
                      <span>
                        {new Date(h.at * 1000).toLocaleString()} · {h.days} days
                      </span>
                      <span>
                        {h.channels} channels · {h.messages} messages ·{' '}
                        {h.errors ? h.errors + ' errors' : h.channels ? 'OK' : 'No channels'}
                      </span>
                    </div>
                  ))}
                </section>
              )}
              {tab === 'Domain' && (
                <section className="space-y-2">
                  <h3 className="font-bold">Current Slack request URL</h3>
                  <code className="block break-all">{webhook}</code>
                  <button className="action" onClick={() => copy(webhook, 'Webhook URL')}>
                    Copy webhook URL
                  </button>
                </section>
              )}
              <section>
                <p>
                  Run a command directly in your project folder, or start this launcher on the same
                  computer before choosing <strong>Run locally</strong>. Confirm one task, then
                  follow the terminal prompts.
                </p>
                <Command task="local" />
              </section>
              {tab === 'Domain' && (
                <section>
                  <h3 className="flex items-center gap-2 font-bold">
                    <Globe size={16} />
                    Custom domain
                  </h3>
                  <p className="mb-2 break-all text-xs opacity-75">
                    Current address · {location.hostname}
                  </p>
                  <ol className="list-decimal space-y-1 pl-5">
                    <li>
                      Choose an unused hostname in an active Cloudflare zone in the same account as
                      your Worker.
                    </li>
                    <li>
                      Run domain setup and approve redeployment, or open{' '}
                      <a
                        className="underline"
                        href="https://dash.cloudflare.com/"
                        target="_blank"
                        rel="noreferrer"
                      >
                        Cloudflare
                      </a>{' '}
                      → Workers &amp; Pages → your Worker → Settings → Domains &amp; Routes → Add →
                      Custom Domain.
                    </li>
                    <li>
                      Test the new HTTPS address. In{' '}
                      <a
                        className="underline"
                        href="https://api.slack.com/apps"
                        target="_blank"
                        rel="noreferrer"
                      >
                        your Slack app
                      </a>{' '}
                      → Event Subscriptions, set the Request URL to your new address followed by{' '}
                      <code>/api/slack/events</code>. Wait for verification and save.
                    </li>
                  </ol>
                  <Command task="domain" />
                </section>
              )}
              {tab === 'Storage & Sync' && (
                <section>
                  <h3 className="flex items-center gap-2 font-bold">
                    <Cloud size={16} />
                    R2 storage
                  </h3>
                  <p>
                    {status?.r2Enabled ? 'Enabled. ' : ''}Store raw events and attachments in
                    Cloudflare R2.
                  </p>
                  <Command task="r2" />
                </section>
              )}
              {tab === 'Slack' && (
                <section>
                  <h3 className="flex items-center gap-2 font-bold">
                    <KeyRound size={16} />
                    Slack credentials &amp; archive password
                  </h3>
                  <p>
                    {status?.slackConfigured ? 'Credentials saved. ' : ''}Enter or rotate secrets in
                    your terminal.
                  </p>
                  <Command task="secrets" />
                </section>
              )}
            </>
          )}
        </div>
      </div>
    </dialog>
  );
}
