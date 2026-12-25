import {
  clearSessionCookie,
  createSessionCookie,
  isAuthenticated,
  isAuthEnabled,
  timingSafeEqual,
} from './auth';
import { isChannelAllowed } from './storage';
import { pausedChannels, slackApiCall, syncWorkspaceFromSlack } from './slack';
import type {
  ApiMessage,
  ChannelRow,
  Env,
  MessageRow,
  ReactionSummary,
  SlackFileMeta,
  UserRow,
} from './types';

function json(data: unknown, status = 200, headers: HeadersInit = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...headers },
  });
}

function safeParseJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

async function hydrateMessages(env: Env, rows: MessageRow[]): Promise<ApiMessage[]> {
  if (rows.length === 0) return [];

  // Group reaction lookups by channel (usually all rows share one channel)
  const byChannel = new Map<string, string[]>();
  for (const r of rows) {
    const list = byChannel.get(r.channel_id) || [];
    list.push(r.ts);
    byChannel.set(r.channel_id, list);
  }

  const reactionMap = new Map<string, Map<string, string[]>>();
  for (const [channelId, timestamps] of byChannel.entries()) {
    // Leave room for the channel parameter under D1's binding limit.
    for (let i = 0; i < timestamps.length; i += 90) {
      const tsList = timestamps.slice(i, i + 90);
      const placeholders = tsList.map(() => '?').join(',');
      const rxRows = await env.DB.prepare(
        `SELECT message_ts, emoji, user_id FROM reactions
       WHERE channel_id = ? AND message_ts IN (${placeholders})
       ORDER BY created_at ASC`,
      )
        .bind(channelId, ...tsList)
        .all<{ message_ts: string; emoji: string; user_id: string }>();

      for (const rx of rxRows.results || []) {
        const key = `${channelId}:${rx.message_ts}`;
        let emojiMap = reactionMap.get(key);
        if (!emojiMap) {
          emojiMap = new Map<string, string[]>();
          reactionMap.set(key, emojiMap);
        }
        const users = emojiMap.get(rx.emoji) || [];
        users.push(rx.user_id);
        emojiMap.set(rx.emoji, users);
      }
    }
  }
  return rows.map((row) => {
    const key = `${row.channel_id}:${row.ts}`;
    const emojiMap = reactionMap.get(key);
    const reactions: ReactionSummary[] = emojiMap
      ? [...emojiMap.entries()].map(([emoji, users]) => ({
          emoji,
          count: users.length,
          users,
        }))
      : [];

    return {
      channelId: row.channel_id,
      ts: row.ts,
      tsNum: row.ts_num,
      userId: row.user_id,
      username: row.username,
      text: row.text,
      threadTs: row.thread_ts,
      subtype: row.subtype,
      replyCount: row.reply_count,
      latestReply: row.latest_reply,
      editedTs: row.edited_ts,
      isDeleted: row.is_deleted === 1,
      files: safeParseJson<SlackFileMeta[]>(row.files_json, []),
      attachments: safeParseJson<unknown[]>(row.attachments_json, []),
      reactions,
    };
  });
}

function buildFtsQuery(input: string): string | null {
  // Quoting makes FTS5 read operators as text and split words the way the index did,
  // so "follow-up" matches "follow" then "up". Punctuation alone has nothing to match.
  const tokens = input.split(/\s+/).filter((t) => /[\p{L}\p{N}]/u.test(t));
  if (tokens.length === 0) return null;
  return tokens.map((t) => `"${t.replaceAll('"', '""')}"*`).join(' AND ');
}

export async function handleApiRequest(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname;

  // --- Auth endpoints ---
  if (path === '/api/auth/status' && request.method === 'GET') {
    const required = isAuthEnabled(env);
    const authenticated = await isAuthenticated(request, env);
    return json({
      authRequired: required,
      authenticated,
      workspaceName: env.WORKSPACE_NAME || 'Slack Freeium',
    });
  }

  if (path === '/api/auth/login' && request.method === 'POST') {
    if (!isAuthEnabled(env)) {
      return json({ ok: true });
    }
    const body = (await request.json().catch(() => ({}))) as { password?: string };
    const provided = (body.password || '').trim();
    if (!provided || !timingSafeEqual(provided, env.APP_PASSWORD!.trim())) {
      return json({ error: 'Invalid password' }, 401);
    }
    const cookie = await createSessionCookie(env, request);
    return json({ ok: true }, 200, { 'Set-Cookie': cookie });
  }

  if (path === '/api/auth/logout' && request.method === 'POST') {
    return json({ ok: true }, 200, { 'Set-Cookie': clearSessionCookie(request) });
  }

  // --- Gate all remaining read/admin routes ---
  if (!(await isAuthenticated(request, env))) {
    return json({ error: 'Unauthorized' }, 401);
  }

  if (path.startsWith('/api/manage/') && request.method === 'POST') {
    if (!isAuthEnabled(env) || request.headers.get('Origin') !== url.origin) {
      return json({ error: 'Set an archive password and sign in to manage Slack.' }, 403);
    }
    const token = env.SLACK_BOT_TOKEN;
    const action = path.slice('/api/manage/'.length);
    const body = await request.json<{ id?: string; paused?: boolean }>().catch(() => null);
    const id = body?.id;
    try {
      if (action === 'pause' && id && /^[A-Z0-9]+$/.test(id) && typeof body?.paused === 'boolean') {
        const key = 'paused:' + id;
        if (body.paused)
          await env.DB.prepare(
            "INSERT OR REPLACE INTO sync_state (key,value,updated_at) VALUES (?, '1', unixepoch())",
          )
            .bind(key)
            .run();
        else await env.DB.prepare('DELETE FROM sync_state WHERE key = ?').bind(key).run();
        return json({ ok: true });
      }
      if (!token) return json({ error: 'Configure the Slack bot token first.' }, 400);
      if (action === 'test') {
        const result = await slackApiCall<{ team: string }>(token, 'auth.test');
        return json({ team: result.team });
      }
      if (action === 'channels') {
        const channels = [];
        let cursor = '';
        do {
          const page: {
            channels: { id: string; name: string; is_member: boolean; is_private: boolean }[];
            response_metadata?: { next_cursor?: string };
          } = await slackApiCall(token, 'conversations.list', {
            types: 'public_channel,private_channel',
            exclude_archived: 1,
            cursor,
            limit: 200,
          });
          for (const ch of page.channels)
            channels.push({
              id: ch.id,
              name: ch.name,
              member: !!ch.is_member,
              private: !!ch.is_private,
            });
          cursor = page.response_metadata?.next_cursor || '';
        } while (cursor);
        return json({ channels });
      }
      if (action === 'join' && id && /^C[A-Z0-9]+$/.test(id)) {
        if (!isChannelAllowed(env, id))
          return json({ error: 'Channel excluded by CHANNEL_ALLOWLIST' }, 403);
        await slackApiCall(token, 'conversations.join', { channel: id });
        return json({ ok: true });
      }
      return json({ error: 'Invalid action' }, 400);
    } catch (e) {
      return json({ error: e instanceof Error ? e.message : 'Slack request failed' }, 502);
    }
  }

  if (path === '/api/activity' && request.method === 'GET') {
    const rows = await env.DB.prepare(
      "SELECT key,value FROM sync_state WHERE key IN ('last_sync_at','last_event_at')",
    ).all<{ key: string; value: string }>();
    const state = Object.fromEntries(rows.results.map((r) => [r.key, Number(r.value)]));
    return json({
      lastEventAt: state.last_event_at || null,
      lastSyncAt: state.last_sync_at || null,
    });
  }
  // --- Status / Health ---
  if (path === '/api/status' && request.method === 'GET') {
    const [chCount, msgCount, userCount, fileCount, stateRows] = await Promise.all([
      env.DB.prepare('SELECT COUNT(*) AS cnt FROM channels').first<{ cnt: number }>(),
      env.DB.prepare('SELECT COUNT(*) AS cnt FROM messages WHERE is_deleted = 0').first<{
        cnt: number;
      }>(),
      env.DB.prepare('SELECT COUNT(*) AS cnt FROM users').first<{ cnt: number }>(),
      env.DB.prepare('SELECT COUNT(*) AS cnt, SUM(size) AS bytes FROM files').first<{
        cnt: number;
        bytes: number;
      }>(),
      env.DB.prepare('SELECT key, value FROM sync_state').all<{ key: string; value: string }>(),
    ]);

    const state: Record<string, string> = {};
    for (const r of stateRows.results || []) state[r.key] = r.value;

    return json({
      workspaceName: env.WORKSPACE_NAME || 'Slack Freeium',
      fileBytes: fileCount?.bytes || 0,
      databaseBytes: stateRows.meta.size_after,
      paused: await pausedChannels(env),
      allowlist:
        env.CHANNEL_ALLOWLIST?.split(',')
          .map((id) => id.trim())
          .filter(Boolean) || [],
      history: safeParseJson(state.sync_history, []),
      r2Enabled: Boolean(env.ARCHIVE_BUCKET),
      slackConfigured: Boolean(env.SLACK_BOT_TOKEN && env.SLACK_SIGNING_SECRET),
      authEnabled: isAuthEnabled(env),
      mode: state.mode || 'empty',
      lastSyncAt: state.last_sync_at ? Number(state.last_sync_at) : null,
      lastEventAt: state.last_event_at ? Number(state.last_event_at) : null,
      counts: {
        channels: Number(chCount?.cnt || 0),
        messages: Number(msgCount?.cnt || 0),
        users: Number(userCount?.cnt || 0),
        files: Number(fileCount?.cnt || 0),
      },
    });
  }

  // --- Channels ---
  if (path === '/api/channels' && request.method === 'GET') {
    const rows = await env.DB.prepare(
      `SELECT
         c.*,
         (SELECT COUNT(*) FROM messages m WHERE m.channel_id = c.id AND m.is_deleted = 0) AS message_count,
         (SELECT MAX(m.ts_num) FROM messages m WHERE m.channel_id = c.id AND m.is_deleted = 0) AS last_message_ts
       FROM channels c
       ORDER BY c.is_archived ASC, c.name ASC`,
    ).all<ChannelRow & { message_count: number; last_message_ts: number | null }>();

    const channels = (rows.results || []).map((c) => ({
      id: c.id,
      name: c.name,
      topic: c.topic,
      purpose: c.purpose,
      isPrivate: c.is_private === 1,
      isArchived: c.is_archived === 1,
      messageCount: Number(c.message_count || 0),
      lastMessageTs: c.last_message_ts,
    }));

    return json({ channels });
  }

  // --- Users ---
  if (path === '/api/users' && request.method === 'GET') {
    const rows = await env.DB.prepare(
      'SELECT * FROM users ORDER BY display_name ASC',
    ).all<UserRow>();
    const users = (rows.results || []).map((u) => ({
      id: u.id,
      name: u.name,
      displayName: u.display_name,
      realName: u.real_name,
      title: u.title,
      avatarUrl: u.avatar_url,
      isBot: u.is_bot === 1,
      color: u.color,
    }));
    return json({ users });
  }

  // --- Messages in a channel ---
  const msgMatch = path.match(/^\/api\/channels\/([^/]+)\/messages$/);
  if (msgMatch && request.method === 'GET') {
    const channelId = decodeURIComponent(msgMatch[1]);
    const limit = Math.min(100, Math.max(1, Number(url.searchParams.get('limit') || 50)));
    const beforeParam = url.searchParams.get('before');
    const beforeTs = beforeParam ? Number(beforeParam) : null;

    const around = Number(url.searchParams.get('around'));
    const after = Number(url.searchParams.get('after'));
    if (around > 0 || after > 0) {
      const pivot = around || after;
      const base =
        'SELECT * FROM messages WHERE channel_id = ? AND (thread_ts IS NULL OR thread_ts = ts) AND ts_num ';
      const left = around
        ? (
            await env.DB.prepare(base + '< ? ORDER BY ts_num DESC LIMIT 26')
              .bind(channelId, pivot)
              .all<MessageRow>()
          ).results
        : [];
      const right = (
        await env.DB.prepare(base + (around ? '>= ?' : '> ?') + ' ORDER BY ts_num ASC LIMIT 26')
          .bind(channelId, pivot)
          .all<MessageRow>()
      ).results;
      const rows = [...left.slice(0, 25).reverse(), ...right.slice(0, 25)];
      return json({
        messages: await hydrateMessages(env, rows),
        hasMore: left.length > 25,
        newer: right.length > 25,
        oldestTs: rows[0]?.ts_num ?? null,
      });
    }
    let stmt;
    if (beforeTs && Number.isFinite(beforeTs)) {
      stmt = env.DB.prepare(
        `SELECT * FROM messages
         WHERE channel_id = ?
           AND (thread_ts IS NULL OR thread_ts = ts)
           AND ts_num < ?
         ORDER BY ts_num DESC
         LIMIT ?`,
      ).bind(channelId, beforeTs, limit + 1);
    } else {
      stmt = env.DB.prepare(
        `SELECT * FROM messages
         WHERE channel_id = ?
           AND (thread_ts IS NULL OR thread_ts = ts)
         ORDER BY ts_num DESC
         LIMIT ?`,
      ).bind(channelId, limit + 1);
    }

    const res = await stmt.all<MessageRow>();
    const fetched = res.results || [];
    const hasMore = fetched.length > limit;
    const pageRows = hasMore ? fetched.slice(0, limit) : fetched;
    pageRows.reverse(); // chronological order for chat view

    const messages = await hydrateMessages(env, pageRows);
    return json({
      messages,
      hasMore,
      oldestTs: pageRows.length > 0 ? pageRows[0].ts_num : null,
    });
  }

  // --- Thread replies ---
  const threadMatch = path.match(/^\/api\/channels\/([^/]+)\/threads\/([^/]+)$/);
  if (threadMatch && request.method === 'GET') {
    const channelId = decodeURIComponent(threadMatch[1]);
    const threadTs = decodeURIComponent(threadMatch[2]);

    const res = await env.DB.prepare(
      `SELECT * FROM messages
       WHERE channel_id = ?
         AND (ts = ? OR thread_ts = ?)
       ORDER BY ts_num ASC`,
    )
      .bind(channelId, threadTs, threadTs)
      .all<MessageRow>();

    const all = await hydrateMessages(env, res.results || []);
    const parent = all.find((m) => m.ts === threadTs) || null;
    const replies = all.filter((m) => m.ts !== threadTs);
    return json({ parent, replies });
  }

  // --- Full-text search (FTS5) ---
  if (path === '/api/search' && request.method === 'GET') {
    const rawQuery = url.searchParams.get('q') || '';
    const channelFilter = url.searchParams.get('channel') || '';
    const ftsQuery = buildFtsQuery(rawQuery);
    const conditions = ['m.is_deleted = 0'];
    const values: (string | number)[] = [];
    if (ftsQuery) {
      conditions.push('messages_fts MATCH ?');
      values.push(ftsQuery);
    }
    if (channelFilter) {
      conditions.push('m.channel_id = ?');
      values.push(channelFilter);
    }
    const sender = url.searchParams.get('sender');
    if (sender) {
      conditions.push('m.user_id = ?');
      values.push(sender);
    }
    for (const key of ['from', 'until']) {
      const value = Number(url.searchParams.get(key));
      if (value > 0) {
        conditions.push(key === 'from' ? 'm.ts_num >= ?' : 'm.ts_num < ?');
        values.push(value);
      }
    }
    if (url.searchParams.get('files') === '1')
      conditions.push("(m.files_json != '[]' OR m.attachments_json != '[]')");
    if (conditions.length === 1 || (rawQuery.trim() && !ftsQuery)) return json({ results: [] });
    const join = ftsQuery
      ? 'JOIN messages_fts ON m.channel_id = messages_fts.channel_id AND m.ts = messages_fts.ts'
      : '';
    const sql = `SELECT m.*, c.name AS channel_name FROM messages m ${join}
      LEFT JOIN channels c ON c.id = m.channel_id WHERE ${conditions.join(' AND ')}
      ORDER BY m.ts_num DESC LIMIT 40`;
    const stmt = values.length ? env.DB.prepare(sql).bind(...values) : env.DB.prepare(sql);

    const rows = await stmt.all<MessageRow & { channel_name: string | null }>();
    const rawResults = rows.results || [];
    const hydrated = await hydrateMessages(env, rawResults);
    const results = hydrated.map((m, idx) => ({
      ...m,
      channelName: rawResults[idx].channel_name || m.channelId,
    }));

    return json({ results });
  }

  // --- Archived file download (from R2) ---
  const fileMatch = path.match(/^\/api\/files\/([^/]+)$/);
  if (fileMatch && request.method === 'GET') {
    const fileId = decodeURIComponent(fileMatch[1]);
    const file = await env.DB.prepare('SELECT * FROM files WHERE id = ?')
      .bind(fileId)
      .first<{ id: string; name: string; mimetype: string; r2_key: string | null }>();

    if (!file || !file.r2_key || !env.ARCHIVE_BUCKET) {
      return json({ error: 'Archived file not available' }, 404);
    }

    const object = await env.ARCHIVE_BUCKET.get(file.r2_key);
    if (!object) {
      return json({ error: 'File object missing from R2' }, 404);
    }

    const headers = new Headers();
    headers.set('Content-Type', file.mimetype || 'application/octet-stream');
    headers.set('Cache-Control', 'private, max-age=86400');
    headers.set('Content-Disposition', `inline; filename="${file.name.replace(/"/g, '')}"`);
    return new Response(object.body, { status: 200, headers });
  }

  // --- Remove demo seed data (only allowed when sync_state.mode === 'demo') ---
  if (path === '/api/admin/clear-demo' && request.method === 'POST') {
    const modeRow = await env.DB.prepare("SELECT value FROM sync_state WHERE key = 'mode'").first<{
      value: string;
    }>();

    if (modeRow?.value !== 'demo') {
      return json(
        { error: 'Database is not in demo mode. Refusing to clear live archive data.' },
        400,
      );
    }

    const now = Math.floor(Date.now() / 1000);
    await env.DB.batch([
      env.DB.prepare('DELETE FROM messages_fts'),
      env.DB.prepare('DELETE FROM reactions'),
      env.DB.prepare('DELETE FROM files'),
      env.DB.prepare('DELETE FROM messages'),
      env.DB.prepare('DELETE FROM channels'),
      env.DB.prepare('DELETE FROM users'),
      env.DB.prepare("DELETE FROM sync_state WHERE key IN ('last_sync_at', 'last_event_at')"),
      env.DB.prepare(
        `INSERT INTO sync_state (key, value, updated_at) VALUES ('mode', 'empty', ?)
         ON CONFLICT(key) DO UPDATE SET value = 'empty', updated_at = excluded.updated_at`,
      ).bind(now),
    ]);

    return json({ ok: true, cleared: true });
  }

  // --- Manual sync / backfill trigger ---
  if (path === '/api/admin/sync' && request.method === 'POST') {
    if (!env.SLACK_BOT_TOKEN) {
      return json(
        {
          error:
            'SLACK_BOT_TOKEN is not configured. Add it with `npx wrangler secret put SLACK_BOT_TOKEN`.',
        },
        400,
      );
    }
    const body = (await request.json().catch(() => ({}))) as {
      lookbackDays?: number;
      channelId?: string;
    };
    try {
      const summary = await syncWorkspaceFromSlack(env, body);
      return json({ ok: true, summary });
    } catch (err) {
      return json({ error: err instanceof Error ? err.message : String(err) }, 500);
    }
  }

  return json({ error: 'Not found' }, 404);
}
