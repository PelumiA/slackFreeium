import { CheckCircle2, Circle, Archive } from 'lucide-react';
import type { ArchiveStatus } from '../types';
export function Onboarding({
  status,
  joined,
  slack,
  sync,
  domain,
}: {
  status: ArchiveStatus;
  joined: boolean;
  slack: () => void;
  sync: () => void;
  domain: () => void;
}) {
  const custom =
    location.protocol === 'https:' &&
    !location.hostname.endsWith('.workers.dev') &&
    !['localhost', '127.0.0.1'].includes(location.hostname);
  const steps = [
    { label: 'Worker responding', done: true },
    { label: 'D1 database connected', done: true },
    {
      label: 'Slack credentials configured',
      done: status.slackConfigured,
      action: 'Connect',
      run: slack,
    },
    { label: 'Bot invited to channels', done: joined, action: 'Manage', run: slack },
    { label: 'Message history imported', done: !!status.lastSyncAt, action: 'Sync now', run: sync },
    { label: 'Custom domain (optional)', done: custom, action: 'Set up', run: domain },
  ];
  const count = steps.filter((s) => s.done).length;
  return (
    <div className="flex-1 overflow-auto px-5 py-10">
      <div className="mx-auto max-w-lg">
        <Archive className="mb-4 text-sky-700 dark:text-sky-400" size={30} />
        <h1 className="text-2xl font-bold tracking-tight">Welcome to {status.workspaceName}</h1>
        <p className="my-3 text-sm">
          Finish setting up your archive · {count} of {steps.length} complete
        </p>
        <div className="mb-4 h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-zinc-700">
          <div
            className="h-full bg-emerald-500"
            style={{ width: (count / steps.length) * 100 + '%' }}
          />
        </div>
        {steps.map((s) => (
          <div
            className="flex min-h-14 items-center gap-3 border-b border-slate-200 py-2 text-sm dark:border-zinc-800"
            key={s.label}
          >
            {s.done ? (
              <CheckCircle2 size={18} className="shrink-0 text-emerald-500" />
            ) : (
              <Circle size={18} className="shrink-0 text-slate-400" />
            )}
            <span className="mr-auto">{s.label}</span>
            {!s.done && s.run && (
              <button className="action" onClick={s.run}>
                {s.action}
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
