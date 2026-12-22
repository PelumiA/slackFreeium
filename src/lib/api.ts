import type {
  ArchiveStatus,
  AuthStatus,
  Channel,
  Message,
  SearchResult,
  SyncSummary,
  User,
} from '../types';

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const resp = await fetch(url, {
    credentials: 'include',
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
  });

  if (!resp.ok) {
    const errBody = (await resp.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error || `Request failed (${resp.status})`);
  }
  return (await resp.json()) as T;
}

export const api = {
  getAuthStatus: () => fetchJson<AuthStatus>('/api/auth/status'),
  login: (password: string) =>
    fetchJson<{ ok: boolean }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ password }),
    }),
  logout: () => fetchJson<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),
  getActivity: () => fetchJson<Pick<ArchiveStatus, 'lastEventAt' | 'lastSyncAt'>>('/api/activity'),
  getStatus: () => fetchJson<ArchiveStatus>('/api/status'),
  getChannels: () => fetchJson<{ channels: Channel[] }>('/api/channels'),
  getUsers: () => fetchJson<{ users: User[] }>('/api/users'),
  manage: <T>(action: string, body: object = {}) =>
    fetchJson<T>('/api/manage/' + action, { method: 'POST', body: JSON.stringify(body) }),
  getMessages: (
    channelId: string,
    before?: number | null,
    limit = 50,
    around?: number,
    after?: number,
  ) => {
    const params = new URLSearchParams({ limit: String(limit) });
    if (around) params.set('around', String(around));
    if (after) params.set('after', String(after));
    if (before) params.set('before', String(before));
    return fetchJson<{
      messages: Message[];
      newer?: boolean;
      hasMore: boolean;
      oldestTs: number | null;
    }>(`/api/channels/${encodeURIComponent(channelId)}/messages?${params.toString()}`);
  },
  getThread: (channelId: string, threadTs: string) =>
    fetchJson<{ parent: Message | null; replies: Message[] }>(
      `/api/channels/${encodeURIComponent(channelId)}/threads/${encodeURIComponent(threadTs)}`,
    ),
  search: (params: URLSearchParams) => {
    return fetchJson<{ results: SearchResult[] }>(`/api/search?${params.toString()}`);
  },
  triggerSync: (lookbackDays = 90) =>
    fetchJson<{ ok: boolean; summary: SyncSummary }>('/api/admin/sync', {
      method: 'POST',
      body: JSON.stringify({ lookbackDays }),
    }),
  clearDemoData: () =>
    fetchJson<{ ok: boolean; cleared: boolean }>('/api/admin/clear-demo', {
      method: 'POST',
    }),
};
