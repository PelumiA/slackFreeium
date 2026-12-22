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
  getStatus: () => fetchJson<ArchiveStatus>('/api/status'),
  getChannels: () => fetchJson<{ channels: Channel[] }>('/api/channels'),
  getUsers: () => fetchJson<{ users: User[] }>('/api/users'),
  getMessages: (channelId: string, before?: number | null, limit = 50) => {
    const params = new URLSearchParams({ limit: String(limit) });
    if (before) params.set('before', String(before));
    return fetchJson<{ messages: Message[]; hasMore: boolean; oldestTs: number | null }>(
      `/api/channels/${encodeURIComponent(channelId)}/messages?${params.toString()}`
    );
  },
  getThread: (channelId: string, threadTs: string) =>
    fetchJson<{ parent: Message | null; replies: Message[] }>(
      `/api/channels/${encodeURIComponent(channelId)}/threads/${encodeURIComponent(threadTs)}`
    ),
  search: (query: string, channelId?: string) => {
    const params = new URLSearchParams({ q: query });
    if (channelId) params.set('channel', channelId);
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
