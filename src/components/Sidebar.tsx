import { Archive, Database, Hash, Lock, LogOut, Moon, Search, Sun, X } from 'lucide-react';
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
  onOpenSearch: () => void;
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
  onOpenSearch,
  onOpenStatus,
  onToggleDark,
  onLogout,
}: SidebarProps) {
  const activeChannels = channels.filter((c) => !c.isArchived);
  const archivedChannels = channels.filter((c) => c.isArchived);

  const sidebarContent = (
    <aside
      className="flex h-full w-[264px] shrink-0 flex-col border-r"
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
            <div className="flex items-center gap-1.5 text-[11px]" style={{ color: 'var(--sidebar-muted)' }}>
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  status?.mode === 'live'
                    ? 'bg-emerald-400'
                    : status?.mode === 'demo'
                      ? 'bg-amber-400'
                      : 'bg-zinc-400'
                }`}
              />
              {status?.mode === 'live'
                ? 'Live archive'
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
          <kbd className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-medium text-white/70">
            Ctrl K
          </kbd>
        </button>
      </div>

      {/* Channel list */}
      <nav className="scroll-subtle flex-1 overflow-y-auto px-2 py-2">
        <div
          className="px-2.5 pb-1.5 text-[11.5px] font-semibold uppercase tracking-wide"
          style={{ color: 'var(--sidebar-muted)' }}
        >
          Channels ({activeChannels.length})
        </div>

        <ul className="space-y-0.5">
          {activeChannels.map((ch) => {
            const active = ch.id === activeChannelId;
            return (
              <li key={ch.id}>
                <button
                  type="button"
                  onClick={() => {
                    onSelectChannel(ch.id);
                    onCloseMobile();
                  }}
                  className={`flex w-full cursor-pointer items-center gap-2 rounded-md px-2.5 py-1.5 text-[14px] transition-colors ${
                    active ? 'font-semibold text-white' : 'hover:bg-white/[0.08]'
                  }`}
                  style={
                    active
                      ? { backgroundColor: 'var(--sidebar-active)' }
                      : { color: 'var(--sidebar-text)' }
                  }
                >
                  {ch.isPrivate ? (
                    <Lock className="h-3.5 w-3.5 shrink-0 opacity-80" />
                  ) : (
                    <Hash className="h-3.5 w-3.5 shrink-0 opacity-80" />
                  )}
                  <span className="flex-1 truncate text-left">{ch.name}</span>
                  {ch.messageCount > 0 && (
                    <span
                      className={`rounded-full px-1.5 text-[11px] tabular-nums ${
                        active ? 'bg-white/20 text-white' : 'text-white/45'
                      }`}
                    >
                      {ch.messageCount}
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>

        {archivedChannels.length > 0 && (
          <>
            <div
              className="mt-5 px-2.5 pb-1.5 text-[11.5px] font-semibold uppercase tracking-wide"
              style={{ color: 'var(--sidebar-muted)' }}
            >
              Archived ({archivedChannels.length})
            </div>
            <ul className="space-y-0.5 opacity-75">
              {archivedChannels.map((ch) => {
                const active = ch.id === activeChannelId;
                return (
                  <li key={ch.id}>
                    <button
                      type="button"
                      onClick={() => {
                        onSelectChannel(ch.id);
                        onCloseMobile();
                      }}
                      className={`flex w-full cursor-pointer items-center gap-2 rounded-md px-2.5 py-1.5 text-[13.5px] transition-colors ${
                        active ? 'font-semibold text-white' : 'hover:bg-white/[0.08]'
                      }`}
                      style={
                        active
                          ? { backgroundColor: 'var(--sidebar-active)' }
                          : { color: 'var(--sidebar-text)' }
                      }
                    >
                      {ch.isPrivate ? (
                        <Lock className="h-3.5 w-3.5 shrink-0 opacity-75" />
                      ) : (
                        <Hash className="h-3.5 w-3.5 shrink-0 opacity-75" />
                      )}
                      <span className="flex-1 truncate text-left">{ch.name}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </>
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
          <span>Storage &amp; Sync</span>
        </button>

        <div className="flex items-center gap-0.5">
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
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-[1px]"
            onClick={onCloseMobile}
          />
          <div className="relative z-10 h-full shadow-2xl">{sidebarContent}</div>
        </div>
      )}
    </>
  );
}
