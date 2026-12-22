import { Archive, Hash, Loader2, Lock, Menu, Search, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { LoginScreen } from './components/LoginScreen';
import { MessageList } from './components/MessageList';
import { SearchModal } from './components/SearchModal';
import { Sidebar } from './components/Sidebar';
import { StatusModal } from './components/StatusModal';
import { ThreadDrawer } from './components/ThreadDrawer';
import { api } from './lib/api';
import type { ArchiveStatus, Channel, Message, SearchResult, User } from './types';

export function App() {
  const [bootLoading, setBootLoading] = useState(true);
  const [authRequired, setAuthRequired] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [workspaceName, setWorkspaceName] = useState('Slack Freeium');

  const [status, setStatus] = useState<ArchiveStatus | null>(null);
  const [channels, setChannels] = useState<Channel[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [activeChannelId, setActiveChannelId] = useState<string | null>(null);

  const [messages, setMessages] = useState<Message[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [oldestTs, setOldestTs] = useState<number | null>(null);

  const [activeThread, setActiveThread] = useState<Message | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [statusOpen, setStatusOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [clearingDemo, setClearingDemo] = useState(false);
  const [confirmBannerClear, setConfirmBannerClear] = useState(false);

  const [darkMode, setDarkMode] = useState(() => {
    try {
      return localStorage.getItem('sf-theme') === 'dark';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    try {
      localStorage.setItem('sf-theme', darkMode ? 'dark' : 'light');
    } catch {
      // ignore storage errors
    }
  }, [darkMode]);

  const usersById = useMemo(() => new Map(users.map((u) => [u.id, u])), [users]);
  const channelsById = useMemo(() => new Map(channels.map((c) => [c.id, c])), [channels]);
  const activeChannel = activeChannelId ? channelsById.get(activeChannelId) || null : null;

  const loadWorkspaceData = useCallback(async () => {
    const [statusRes, channelsRes, usersRes] = await Promise.all([
      api.getStatus(),
      api.getChannels(),
      api.getUsers(),
    ]);
    setStatus(statusRes);
    setWorkspaceName(statusRes.workspaceName);
    setChannels(channelsRes.channels);
    setUsers(usersRes.users);
    setActiveChannelId((prev) => {
      if (prev && channelsRes.channels.some((c) => c.id === prev)) return prev;
      return channelsRes.channels[0]?.id ?? null;
    });
  }, []);

  const boot = useCallback(async () => {
    setBootLoading(true);
    try {
      const auth = await api.getAuthStatus();
      setWorkspaceName(auth.workspaceName);
      setAuthRequired(auth.authRequired);
      setAuthenticated(auth.authenticated);
      if (auth.authenticated) {
        await loadWorkspaceData();
      }
    } catch (err) {
      console.error('Boot error:', err);
    } finally {
      setBootLoading(false);
    }
  }, [loadWorkspaceData]);

  useEffect(() => {
    boot();
  }, [boot]);

  const loadChannelMessages = useCallback(async (channelId: string) => {
    setLoadingMessages(true);
    try {
      const res = await api.getMessages(channelId, null, 50);
      setMessages(res.messages);
      setHasMore(res.hasMore);
      setOldestTs(res.oldestTs);
    } catch (err) {
      console.error('Failed to load messages:', err);
      setMessages([]);
      setHasMore(false);
    } finally {
      setLoadingMessages(false);
    }
  }, []);

  useEffect(() => {
    if (!authenticated || !activeChannelId) return;
    setActiveThread(null);
    loadChannelMessages(activeChannelId);
  }, [authenticated, activeChannelId, loadChannelMessages]);

  // Global keyboard shortcuts: Cmd/Ctrl+K for Search, Escape to close drawers/modals
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((v) => !v);
      } else if (e.key === 'Escape') {
        setSearchOpen(false);
        setStatusOpen(false);
        setActiveThread(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleLoadOlder = async () => {
    if (!activeChannelId || !oldestTs || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const res = await api.getMessages(activeChannelId, oldestTs, 50);
      setMessages((prev) => [...res.messages, ...prev]);
      setHasMore(res.hasMore);
      setOldestTs(res.oldestTs);
    } finally {
      setLoadingOlder(false);
    }
  };

  const handleJumpToSearchResult = async (result: SearchResult) => {
    if (result.channelId !== activeChannelId) {
      setActiveChannelId(result.channelId);
    }
    if (result.threadTs) {
      const res = await api.getThread(result.channelId, result.threadTs);
      if (res.parent) setActiveThread(res.parent);
    } else if (result.replyCount > 0) {
      setActiveThread(result);
    }
  };

  const handleLogout = async () => {
    await api.logout();
    setAuthenticated(false);
    setChannels([]);
    setMessages([]);
    setActiveChannelId(null);
  };

  const handleDemoCleared = async () => {
    setMessages([]);
    setActiveThread(null);
    setActiveChannelId(null);
    setHasMore(false);
    setOldestTs(null);
    await loadWorkspaceData();
  };

  const handleBannerClearDemo = async () => {
    setClearingDemo(true);
    try {
      await api.clearDemoData();
      setConfirmBannerClear(false);
      await handleDemoCleared();
    } catch (err) {
      console.error('Failed to clear demo data:', err);
    } finally {
      setClearingDemo(false);
    }
  };

  if (bootLoading) {
    return (
      <div className="flex h-full items-center justify-center bg-white dark:bg-[#1A1D21]">
        <Loader2 className="h-6 w-6 animate-spin text-slate-400" />
      </div>
    );
  }

  if (authRequired && !authenticated) {
    return (
      <LoginScreen
        workspaceName={workspaceName}
        onSuccess={async () => {
          setAuthenticated(true);
          await loadWorkspaceData();
        }}
      />
    );
  }

  return (
    <div className="flex h-full w-full overflow-hidden bg-white text-slate-900 dark:bg-[#1A1D21] dark:text-zinc-100">
      <Sidebar
        workspaceName={workspaceName}
        channels={channels}
        activeChannelId={activeChannelId}
        status={status}
        darkMode={darkMode}
        authEnabled={authRequired}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        onSelectChannel={(id) => setActiveChannelId(id)}
        onOpenSearch={() => setSearchOpen(true)}
        onOpenStatus={() => setStatusOpen(true)}
        onToggleDark={() => setDarkMode((d) => !d)}
        onLogout={handleLogout}
      />

      {/* Main content pane */}
      <main className="flex min-w-0 flex-1 flex-col">
        {/* Top bar */}
        <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-slate-200 px-4 dark:border-zinc-800">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="cursor-pointer rounded-md p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden dark:text-zinc-300 dark:hover:bg-zinc-800"
              aria-label="Open channels"
            >
              <Menu className="h-5 w-5" />
            </button>

            {activeChannel ? (
              <div className="flex min-w-0 items-baseline gap-2.5">
                <h1 className="flex items-center gap-1 text-[17px] font-bold tracking-tight text-slate-900 dark:text-white">
                  {activeChannel.isPrivate ? (
                    <Lock className="h-4 w-4 shrink-0 text-slate-500 dark:text-zinc-400" />
                  ) : (
                    <Hash className="h-4 w-4 shrink-0 text-slate-500 dark:text-zinc-400" />
                  )}
                  <span className="truncate">{activeChannel.name}</span>
                </h1>
                {activeChannel.topic && (
                  <p className="hidden truncate text-[13px] text-slate-500 md:block dark:text-zinc-400">
                    {activeChannel.topic}
                  </p>
                )}
              </div>
            ) : (
              <h1 className="text-[16px] font-bold text-slate-900 dark:text-white">
                {workspaceName}
              </h1>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {activeChannel && (
              <span className="hidden rounded-full bg-slate-100 px-2.5 py-0.5 text-[11.5px] font-medium text-slate-600 sm:inline-block dark:bg-zinc-800 dark:text-zinc-300">
                Read-only archive
              </span>
            )}
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="cursor-pointer rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 lg:hidden dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white"
              aria-label="Search"
            >
              <Search className="h-4.5 w-4.5" />
            </button>
          </div>
        </header>

        {/* Demo data preview banner */}
        {status?.mode === 'demo' && (
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2 text-[12.5px] text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-200">
            <span>
              Viewing <strong>demo preview data</strong>. Remove it before syncing your real Slack
              workspace.
            </span>
            <div className="flex items-center gap-1.5">
              {!confirmBannerClear ? (
                <button
                  type="button"
                  onClick={() => setConfirmBannerClear(true)}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-amber-300 bg-white px-2.5 py-1 text-[12px] font-semibold text-amber-900 transition-colors hover:bg-amber-100 dark:border-amber-700/70 dark:bg-amber-900/40 dark:text-amber-100 dark:hover:bg-amber-900/70"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Remove Demo Data
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => setConfirmBannerClear(false)}
                    disabled={clearingDemo}
                    className="cursor-pointer rounded-md border border-amber-300 px-2 py-1 text-[12px] font-medium hover:bg-amber-100 dark:border-amber-700/70 dark:hover:bg-amber-900/50"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleBannerClearDemo}
                    disabled={clearingDemo}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-md bg-rose-600 px-2.5 py-1 text-[12px] font-semibold text-white transition-colors hover:bg-rose-700 disabled:opacity-60"
                  >
                    {clearingDemo && <Loader2 className="h-3 w-3 animate-spin" />}
                    Confirm Remove
                  </button>
                </>
              )}
            </div>
          </div>
        )}

        {/* Channel stream or empty onboarding */}
        {activeChannel ? (
          <MessageList
            channel={activeChannel}
            messages={messages}
            usersById={usersById}
            channelsById={channelsById}
            loading={loadingMessages}
            loadingOlder={loadingOlder}
            hasMore={hasMore}
            onLoadOlder={handleLoadOlder}
            onSelectChannel={(id) => setActiveChannelId(id)}
            onOpenThread={(msg) => setActiveThread(msg)}
          />
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
            <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-500 dark:bg-zinc-800 dark:text-zinc-300">
              <Archive className="h-7 w-7" />
            </div>
            <h2 className="text-[20px] font-bold tracking-tight text-slate-900 dark:text-white">
              No channels archived yet
            </h2>
            <p className="mt-2 max-w-md text-[14px] text-slate-500 dark:text-zinc-400">
              Connect your Slack app tokens and run a backfill sync—or run{' '}
              <code className="font-mono-code rounded bg-slate-100 px-1.5 py-0.5 text-[12.5px] dark:bg-zinc-800">
                npm run db:seed:local
              </code>{' '}
              to preview with sample channels.
            </p>
            <button
              type="button"
              onClick={() => setStatusOpen(true)}
              className="mt-5 cursor-pointer rounded-lg bg-[#1264A3] px-4 py-2 text-[13.5px] font-semibold text-white transition-colors hover:bg-[#0f5285]"
            >
              Open Storage &amp; Sync
            </button>
          </div>
        )}
      </main>

      {/* Right slide-over thread drawer */}
      {activeChannel && activeThread && (
        <div className="fixed inset-y-0 right-0 z-30 flex w-full max-w-[400px] shadow-2xl xl:static xl:z-auto xl:shadow-none">
          <ThreadDrawer
            channel={activeChannel}
            parentMessage={activeThread}
            usersById={usersById}
            channelsById={channelsById}
            onSelectChannel={(id) => setActiveChannelId(id)}
            onClose={() => setActiveThread(null)}
          />
        </div>
      )}

      <SearchModal
        open={searchOpen}
        usersById={usersById}
        onClose={() => setSearchOpen(false)}
        onJumpToResult={handleJumpToSearchResult}
      />

      <StatusModal
        open={statusOpen}
        status={status}
        onClose={() => setStatusOpen(false)}
        onSynced={async () => {
          await loadWorkspaceData();
          if (activeChannelId) await loadChannelMessages(activeChannelId);
        }}
        onDemoCleared={handleDemoCleared}
      />
    </div>
  );
}
