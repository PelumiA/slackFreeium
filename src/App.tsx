import { useStream } from './useStream';
import { TimeFormat, notify, Skeleton, Toast, usePreference } from './lib/ui';
import { Onboarding } from './components/Onboarding';
import type { Tab, SlackChannel } from './components/Settings';
import { CalendarDays, Hash, Loader2, Lock, Menu, Search, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { LoginScreen } from './components/LoginScreen';
import { MessageList } from './components/MessageList';
import { SearchModal } from './components/SearchModal';
import { Sidebar } from './components/Sidebar';
import { Settings } from './components/Settings';
import { StatusModal } from './components/StatusModal';
import { ThreadDrawer } from './components/ThreadDrawer';
import { api } from './lib/api';
import type { ArchiveStatus, Channel, User } from './types';

export function App() {
  const [bootLoading, setBootLoading] = useState(true);
  const [authRequired, setAuthRequired] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [workspaceName, setWorkspaceName] = useState('Slack Freeium');

  const [status, setStatus] = useState<ArchiveStatus | null>(null);
  const [channels, setChannels] = useState<Channel[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const {
    view,
    navigate,
    select,
    messages,
    thread: activeThread,
    setThread: setActiveThread,
    loading: loadingMessages,
    paging,
    older,
    newer,
    error,
    page,
  } = useStream(channels, authenticated);
  const activeChannelId = view.id;
  const [search, setSearch] = useState<'quick' | 'messages' | null>(null);
  const [settings, setSettings] = useState<Tab | null>(null);
  const [available, setAvailable] = useState<SlackChannel[]>([]);
  const [name, setName] = usePreference('name', '');
  const [compact, setCompact] = usePreference('compact', false);
  const [hour12, setHour12] = usePreference(
    'hour12',
    Intl.DateTimeFormat(undefined, { hour: 'numeric' }).resolvedOptions().hour12 ?? true,
  );
  const [failed, setFailed] = useState(false);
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
    if (statusRes.authEnabled && statusRes.slackConfigured && !channelsRes.channels.length)
      api
        .manage<{ channels: SlackChannel[] }>('channels')
        .then((r) => setAvailable(r.channels))
        .catch(() => notify('Could not check Slack membership. Open Slack settings to retry.'));
  }, []);

  const boot = useCallback(async () => {
    setFailed(false);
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
      setFailed(true);
      console.error('Boot error:', err);
    } finally {
      setBootLoading(false);
    }
  }, [loadWorkspaceData]);

  useEffect(() => {
    boot();
  }, [boot]);

  useEffect(() => {
    if (!authenticated) return;
    const timer = setInterval(() => {
      if (!document.hidden)
        api
          .getActivity()
          .then((activity) => setStatus((prev) => (prev ? { ...prev, ...activity } : null)))
          .catch(() => notify('Could not refresh archive status.'));
    }, 60000);
    return () => clearInterval(timer);
  }, [authenticated]);
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (!authenticated || document.querySelector('dialog[open]')) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setMobileMenuOpen(false);
        setSearch('quick');
      } else if (e.key === 'Escape') {
        if (statusOpen) setStatusOpen(false);
        else if (mobileMenuOpen) setMobileMenuOpen(false);
        else setActiveThread(null);
      }
    }
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [authenticated, statusOpen, mobileMenuOpen, setActiveThread]);
  const handleLogout = async () => {
    await api.logout();
    setAuthenticated(false);
    setChannels([]);
    setAvailable([]);
    setSettings(null);
    setSearch(null);
    setStatus(null);
  };

  const handleDemoCleared = async () => {
    notify('Demo data removed');
    await loadWorkspaceData();
  };

  const handleBannerClearDemo = async () => {
    setClearingDemo(true);
    try {
      await api.clearDemoData();
      setConfirmBannerClear(false);
      await handleDemoCleared();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to remove demo data');
    } finally {
      setClearingDemo(false);
    }
  };

  if (bootLoading) return <Skeleton />;
  if (failed)
    return (
      <div className="grid h-full place-content-center gap-4">
        <p>Could not load your archive.</p>
        <button className="action" onClick={boot}>
          Retry
        </button>
      </div>
    );
  if (authRequired && !authenticated) {
    return (
      <LoginScreen
        workspaceName={workspaceName}
        onSuccess={async () => {
          await boot();
        }}
      />
    );
  }

  return (
    <TimeFormat.Provider value={hour12}>
      <div
        data-compact={compact}
        className="flex h-full w-full overflow-hidden bg-white text-slate-900 dark:bg-[#1A1D21] dark:text-zinc-100"
      >
        <Toast />
        <Sidebar
          onQuick={() => setSearch('quick')}
          workspaceName={name.trim() || workspaceName}
          channels={channels}
          activeChannelId={activeChannelId}
          status={status}
          darkMode={darkMode}
          authEnabled={authRequired}
          mobileOpen={mobileMenuOpen}
          onCloseMobile={() => setMobileMenuOpen(false)}
          onSelectChannel={select}
          onOpenSearch={() => setSearch('messages')}
          onOpenSettings={() => {
            setSettings('General');
            api
              .getStatus()
              .then(setStatus)
              .catch(() => notify('Could not refresh status'));
          }}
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
                  <h1 className="flex min-w-0 items-center gap-1 text-[17px] font-bold tracking-tight text-slate-900 dark:text-white">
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
                <label
                  className="relative flex size-10 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
                  title="Jump to date"
                >
                  <CalendarDays size={18} />
                  <input
                    type="date"
                    aria-label="Jump to date"
                    className="absolute inset-0 w-full cursor-pointer opacity-0"
                    onClick={(e) => {
                      try {
                        e.currentTarget.showPicker();
                      } catch {
                        /* native picker */
                      }
                    }}
                    onChange={(e) => {
                      if (e.target.value)
                        navigate({
                          id: view.id,
                          target: new Date(e.target.value + 'T00:00:00').getTime() / 1000,
                        });
                      e.target.value = '';
                    }}
                  />
                </label>
              )}
              <button
                type="button"
                onClick={() => setSearch('messages')}
                className="cursor-pointer rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white"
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
          {error ? (
            <div className="m-auto space-y-2">
              {error}{' '}
              <button className="action" onClick={() => navigate(view)}>
                Retry
              </button>
            </div>
          ) : activeChannel ? (
            <MessageList
              channel={activeChannel}
              messages={messages}
              usersById={usersById}
              channelsById={channelsById}
              loading={loadingMessages}
              loadingOlder={paging}
              hasMore={older}
              newer={newer}
              onLoadOlder={() => page()}
              onNewer={() => page(true)}
              target={view.target}
              offset={view.offset}
              latest={() => navigate({ id: view.id })}
              onSelectChannel={select}
              onOpenThread={(msg) => setActiveThread(msg)}
            />
          ) : (
            status && (
              <Onboarding
                status={status}
                joined={available.some((c) => c.member) || !!status.lastEventAt}
                slack={() => setSettings('Slack')}
                domain={() => setSettings('Domain')}
                sync={() => setStatusOpen(true)}
              />
            )
          )}
        </main>

        {/* Right slide-over thread drawer */}
        {activeChannel && activeThread && (
          <div className="fixed inset-y-0 right-0 z-30 flex w-full max-w-[400px] shadow-2xl xl:static xl:z-auto xl:shadow-none">
            <ThreadDrawer
              target={view.reply}
              key={activeThread.ts}
              channel={activeChannel}
              parentMessage={activeThread}
              usersById={usersById}
              channelsById={channelsById}
              onSelectChannel={select}
              onClose={() => setActiveThread(null)}
            />
          </div>
        )}

        {search && (
          <SearchModal
            quick={search === 'quick'}
            channels={channels}
            usersById={usersById}
            onClose={() => setSearch(null)}
            onSelectChannel={select}
            onJumpToResult={(r) =>
              navigate({ id: r.channelId, target: Number(r.threadTs || r.ts), reply: r.ts })
            }
          />
        )}
        {settings && status && (
          <Settings
            initial={settings}
            onClose={() => setSettings(null)}
            status={status}
            refresh={loadWorkspaceData}
            available={available}
            setAvailable={setAvailable}
            onSync={() => {
              setSettings(null);
              setStatusOpen(true);
            }}
            name={name}
            setName={setName}
            hour12={hour12}
            setHour12={setHour12}
            compact={compact}
            setCompact={setCompact}
            dark={darkMode}
            setDark={setDarkMode}
          />
        )}
        <StatusModal
          open={statusOpen}
          status={status}
          onClose={() => setStatusOpen(false)}
          onFailed={() =>
            api
              .getStatus()
              .then(setStatus)
              .catch(() => notify('Could not refresh status'))
          }
          onSynced={async () => {
            await loadWorkspaceData();
            if (activeChannelId) navigate({ id: activeChannelId });
          }}
          onDemoCleared={handleDemoCleared}
        />
      </div>
    </TimeFormat.Provider>
  );
}
