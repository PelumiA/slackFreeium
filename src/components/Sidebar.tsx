import { usePreference } from '../lib/ui';
import { formatRelativeTime } from '../lib/mrkdwn';
import {
  Star,
  ChevronDown,
  Archive,
  Database,
  Hash,
  Lock,
  LogOut,
  Moon,
  Search,
  Sun,
  Wrench,
  X,
} from 'lucide-react';
import type { ArchiveStatus, Channel } from '../types';

interface SidebarProps {
  workspaceName: string;
  channels: Channel[];
  activeChannelId: string | null;
  status: ArchiveStatus | null;
  darkMode: boolean;
  authEnabled: boolean;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onSelectChannel: (channelId: string) => void;
  onQuick: () => void;
  onOpenSearch: () => void;
  onOpenSettings: () => void;
  onOpenStatus: () => void;
  onToggleDark: () => void;
  onLogout: () => void;
}

export function Sidebar({
  workspaceName,
  channels,
  activeChannelId,
  status,
  darkMode,
  authEnabled,
  mobileOpen,
  onCloseMobile,
  onSelectChannel,
  onQuick,
  onOpenSearch,
  onOpenSettings,
  onOpenStatus,
  onToggleDark,
  onLogout,
}: SidebarProps) {
  const [pins, setPins] = usePreference<string[]>('pins', []);
  const [closed, setClosed] = usePreference<string[]>('collapsed', []);
  const groups = ['Pinned', 'Channels', 'Archived'].map((label) => ({
    label,
    items: channels.filter((c) =>
      label === 'Pinned'
        ? pins.includes(c.id)
        : !pins.includes(c.id) && c.isArchived === (label === 'Archived'),
    ),
  }));

  const sidebarContent = (
    <aside
      className="flex h-full w-[min(88vw,280px)] lg:w-[264px] shrink-0 flex-col border-r"
      style={{
        backgroundColor: 'var(--sidebar-bg)',
        borderColor: 'var(--sidebar-border)',
        color: 'var(--sidebar-text)',
      }}
    >
      {/* Workspace header */}
      <div
        className="flex h-14 items-center justify-between border-b px-4"
        style={{ borderColor: 'var(--sidebar-border)' }}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-white/12 text-white">
            <Archive className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="truncate text-[15px] font-bold tracking-tight text-white">
              {workspaceName}
            </div>
            <div
              className="flex items-center gap-1.5 text-[11px]"
              style={{ color: 'var(--sidebar-muted)' }}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  status?.lastEventAt && Date.now() / 1000 - status.lastEventAt < 3600
                    ? 'bg-emerald-400'
                    : status?.mode === 'demo'
                      ? 'bg-amber-400'
                      : 'bg-zinc-400'
                }`}
              />
              {status?.mode === 'live' || status?.lastEventAt
                ? status?.lastEventAt
                  ? 'Last event ' + formatRelativeTime(status.lastEventAt)
                  : 'Awaiting live events'
                : status?.mode === 'demo'
                  ? 'Demo preview'
                  : 'Read-only archive'}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          className="rounded p-1 text-white/70 hover:bg-white/10 lg:hidden"
          aria-label="Close sidebar"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Quick search trigger */}
      <div className="px-3 pt-3 pb-2">
        <button
          type="button"
          onClick={() => {
            onOpenSearch();
            onCloseMobile();
          }}
          className="flex w-full cursor-pointer items-center gap-2 rounded-md border border-white/10 bg-white/[0.06] px-2.5 py-1.5 text-left text-[13px] text-white/75 transition-colors hover:bg-white/[0.11] hover:text-white"
        >
          <Search className="h-3.5 w-3.5 shrink-0 opacity-80" />
          <span className="flex-1 truncate">Search messages...</span>
        </button>
        <button
          onClick={() => {
            onQuick();
            onCloseMobile();
          }}
          className="flex w-full items-center justify-between px-2.5 pt-2 text-xs text-white/75 hover:text-white"
        >
          Switch channel <kbd className="rounded bg-white/10 px-1.5 py-1">Ctrl K</kbd>
        </button>
      </div>
      <nav className="scroll-subtle min-h-0 flex-1 overflow-y-auto px-2">
        {groups.map(
          ({ label, items }) =>
            items.length > 0 && (
              <section key={label} className="mb-3">
                <button
                  className="flex w-full items-center gap-1 py-2 text-xs font-semibold text-white/70"
                  aria-expanded={!closed.includes(label)}
                  onClick={() =>
                    setClosed(
                      closed.includes(label)
                        ? closed.filter((x) => x !== label)
                        : [...closed, label],
                    )
                  }
                >
                  <ChevronDown size={14} className={closed.includes(label) ? '-rotate-90' : ''} />
                  {label} ({items.length})
                </button>
                {!closed.includes(label) &&
                  items.map((ch) => {
                    const pinned = pins.includes(ch.id);
                    return (
                      <div
                        key={ch.id}
                        className={
                          'group flex items-center rounded-md px-2 ' +
                          (ch.id === activeChannelId
                            ? 'bg-[#1264a3] text-white'
                            : 'hover:bg-white/10')
                        }
                      >
                        <button
                          className="flex min-w-0 flex-1 items-center gap-2 py-1.5 text-sm"
                          onClick={() => {
                            onSelectChannel(ch.id);
                            onCloseMobile();
                          }}
                        >
                          {ch.isPrivate ? <Lock size={14} /> : <Hash size={14} />}
                          <span className="flex-1 truncate text-left">{ch.name}</span>
                          <span className="text-[11px] opacity-70">
                            {status?.paused.includes(ch.id) ? 'Paused' : ch.messageCount || ''}
                          </span>
                        </button>
                        <button
                          title={(pinned ? 'Unpin ' : 'Pin ') + ch.name}
                          className={
                            'p-1.5 ' +
                            (pinned
                              ? 'text-amber-300'
                              : 'opacity-60 lg:opacity-0 group-hover:opacity-100 focus:opacity-100')
                          }
                          onClick={() =>
                            setPins(pinned ? pins.filter((p) => p !== ch.id) : [...pins, ch.id])
                          }
                        >
                          <Star size={14} fill={pinned ? 'currentColor' : 'none'} />
                        </button>
                      </div>
                    );
                  })}
              </section>
            ),
        )}
      </nav>

      {/* Footer actions */}
      <div
        className="flex items-center justify-between gap-1 border-t px-2.5 py-2.5"
        style={{ borderColor: 'var(--sidebar-border)' }}
      >
        <button
          type="button"
          onClick={() => {
            onOpenStatus();
            onCloseMobile();
          }}
          className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-[12.5px] text-white/80 transition-colors hover:bg-white/10 hover:text-white"
        >
          <Database className="h-3.5 w-3.5" />
          <span className="whitespace-nowrap">Storage &amp; Sync</span>
        </button>

        <div className="flex items-center gap-0.5">
          <button
            type="button"
            aria-label="Settings"
            title="Settings"
            onClick={() => {
              onCloseMobile();
              onOpenSettings();
            }}
            className="cursor-pointer rounded-md p-1.5 text-white/75 hover:bg-white/10 hover:text-white"
          >
            <Wrench className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onToggleDark}
            title={darkMode ? 'Switch to light canvas' : 'Switch to dark canvas'}
            className="cursor-pointer rounded-md p-1.5 text-white/75 transition-colors hover:bg-white/10 hover:text-white"
          >
            {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
          {authEnabled && (
            <button
              type="button"
              onClick={onLogout}
              title="Sign out"
              className="cursor-pointer rounded-md p-1.5 text-white/75 transition-colors hover:bg-white/10 hover:text-white"
            >
              <LogOut className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>
    </aside>
  );

  return (
    <>
      {/* Desktop sidebar */}
      <div className="hidden h-full lg:block">{sidebarContent}</div>

      {/* Mobile overlay */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div className="fixed inset-0 bg-black/50 backdrop-blur-[1px]" onClick={onCloseMobile} />
          <div className="relative z-10 h-full shadow-2xl">{sidebarContent}</div>
        </div>
      )}
    </>
  );
}
