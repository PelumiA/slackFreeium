import { hmacSha256Hex, timingSafeEqual } from './auth';
import {
  addReaction,
  archiveRawEventToR2,
  isChannelAllowed,
  markMessageDeleted,
  removeReaction,
  setSyncState,
  upsertChannel,
  upsertMessage,
  upsertUser,
} from './storage';
import type { Env, SlackEventPayload } from './types';

const SLACK_API_BASE = 'https://slack.com/api';

export async function verifySlackSignature(
  request: Request,
  rawBody: string,
  signingSecret: string,
): Promise<boolean> {
  const timestamp = request.headers.get('X-Slack-Request-Timestamp');
  const signature = request.headers.get('X-Slack-Signature');
  if (!timestamp || !signature) return false;

  const tsNum = Number(timestamp);
  if (!Number.isFinite(tsNum)) return false;
  // Reject requests older than 5 minutes to protect against replay attacks
  if (Math.abs(Math.floor(Date.now() / 1000) - tsNum) > 300) return false;

  const baseString = `v0:${timestamp}:${rawBody}`;
  const computed = `v0=${await hmacSha256Hex(signingSecret, baseString)}`;
  return timingSafeEqual(computed, signature);
}

export async function slackApiCall<T extends Record<string, unknown>>(
  token: string,
  method: string,
  params: Record<string, string | number | undefined> = {},
): Promise<T> {
  const url = new URL(`${SLACK_API_BASE}/${method}`);
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== '') url.searchParams.set(k, String(v));
  }

  for (let attempt = 0; attempt < 3; attempt++) {
    const post = method === 'conversations.join' || method === 'auth.test';
    const resp = await fetch(post ? url.origin + url.pathname : url.toString(), {
      method: post ? 'POST' : 'GET',
      body: post ? url.searchParams : undefined,
      headers: { Authorization: `Bearer ${token}` },
    });

    if (resp.status === 429) {
      const retryAfter = Math.min(Number(resp.headers.get('Retry-After') || 5), 30);
      await new Promise((r) => setTimeout(r, retryAfter * 1000));
      continue;
    }

    const data = (await resp.json()) as T & { ok?: boolean; error?: string };
    if (!data.ok) {
      throw new Error(`Slack API ${method} failed: ${data.error || resp.statusText}`);
    }
    return data;
  }

  throw new Error(`Slack API ${method} rate-limited after retries`);
}

export async function processSlackEvent(env: Env, payload: SlackEventPayload): Promise<void> {
  const event = payload.event;
  if (!event || typeof event.type !== 'string') return;

  const eventId = payload.event_id || crypto.randomUUID();
  const type = event.type;

  if (type === 'message' || type === 'reaction_added' || type === 'reaction_removed') {
    const id = type === 'message' ? event.channel : (event.item as { channel?: string })?.channel;
    if (
      typeof id === 'string' &&
      (await env.DB.prepare('SELECT 1 FROM sync_state WHERE key = ?')
        .bind('paused:' + id)
        .first())
    )
      return;
  }
  if (type === 'message') {
    const channelId = typeof event.channel === 'string' ? event.channel : '';
    if (!channelId || !isChannelAllowed(env, channelId)) return;

    const subtype = typeof event.subtype === 'string' ? event.subtype : undefined;

    if (subtype === 'message_changed') {
      const inner = event.message as Record<string, unknown> | undefined;
      if (!inner || typeof inner.ts !== 'string') return;
      const r2Key = await archiveRawEventToR2(env, channelId, inner.ts, eventId, payload);
      await upsertMessage(env, channelId, inner, r2Key);
      return;
    }

    if (subtype === 'message_deleted') {
      const deletedTs = typeof event.deleted_ts === 'string' ? event.deleted_ts : '';
      if (!deletedTs) return;
      await archiveRawEventToR2(env, channelId, deletedTs, eventId, payload);
      await markMessageDeleted(env, channelId, deletedTs);
      return;
    }

    // Ensure channel exists in metadata table (even before a full sync)
    const chExists = await env.DB.prepare('SELECT id FROM channels WHERE id = ?')
      .bind(channelId)
      .first();
    if (!chExists && env.SLACK_BOT_TOKEN) {
      try {
        const info = await slackApiCall<{ channel: Record<string, unknown> }>(
          env.SLACK_BOT_TOKEN,
          'conversations.info',
          { channel: channelId },
        );
        if (info.channel) await upsertChannel(env, info.channel);
      } catch {
        await upsertChannel(env, {
          id: channelId,
          name: channelId.toLowerCase(),
          is_private: event.channel_type === 'group',
          is_member: true,
        });
      }
    }

    // Ensure author profile exists if new
    if (typeof event.user === 'string' && env.SLACK_BOT_TOKEN) {
      const userExists = await env.DB.prepare('SELECT id FROM users WHERE id = ?')
        .bind(event.user)
        .first();
      if (!userExists) {
        try {
          const info = await slackApiCall<{ user: Record<string, unknown> }>(
            env.SLACK_BOT_TOKEN,
            'users.info',
            { user: event.user },
          );
          if (info.user) await upsertUser(env, info.user);
        } catch {
          // Ignore missing user info errors
        }
      }
    }

    const ts = typeof event.ts === 'string' ? event.ts : '';
    if (!ts) return;
    const r2Key = await archiveRawEventToR2(env, channelId, ts, eventId, payload);
    await upsertMessage(env, channelId, event, r2Key);
    await setSyncState(env, 'last_event_at', String(Math.floor(Date.now() / 1000)));
    return;
  }

  if (type === 'reaction_added' || type === 'reaction_removed') {
    const item = event.item as Record<string, unknown> | undefined;
    if (!item || item.type !== 'message') return;
    const channelId = typeof item.channel === 'string' ? item.channel : '';
    const messageTs = typeof item.ts === 'string' ? item.ts : '';
    const emoji = typeof event.reaction === 'string' ? event.reaction : '';
    const userId = typeof event.user === 'string' ? event.user : '';
    if (!channelId || !messageTs || !emoji || !userId || !isChannelAllowed(env, channelId)) return;

    if (type === 'reaction_added') {
      await addReaction(env, channelId, messageTs, emoji, userId);
    } else {
      await removeReaction(env, channelId, messageTs, emoji, userId);
    }
    return;
  }

  if (type === 'channel_rename' || type === 'channel_created') {
    const ch = event.channel as Record<string, unknown> | undefined;
    if (ch && typeof ch.id === 'string' && isChannelAllowed(env, ch.id)) {
      await upsertChannel(env, ch);
    }
    return;
  }

  if (type === 'channel_archive' || type === 'channel_unarchive') {
    const channelId = typeof event.channel === 'string' ? event.channel : '';
    if (!channelId) return;
    await env.DB.prepare('UPDATE channels SET is_archived = ?, updated_at = ? WHERE id = ?')
      .bind(type === 'channel_archive' ? 1 : 0, Math.floor(Date.now() / 1000), channelId)
      .run();
    return;
  }

  if (type === 'user_change' || type === 'team_join') {
    const user = event.user as Record<string, unknown> | undefined;
    if (user && typeof user.id === 'string') {
      await upsertUser(env, user);
    }
  }
}

export interface SyncResult {
  channelsSynced: number;
  usersSynced: number;
  messagesSynced: number;
  repliesSynced: number;
  errors: string[];
}

export async function pausedChannels(env: Env) {
  const rows = await env.DB.prepare("SELECT key FROM sync_state WHERE key LIKE 'paused:%'").all<{
    key: string;
  }>();
  return rows.results.map((row) => row.key.slice(7));
}

export async function syncWorkspaceFromSlack(
  env: Env,
  options: { lookbackDays?: number; channelId?: string } = {},
) {
  let summary: SyncResult | undefined;
  try {
    summary = await runSync(env, options);
    return summary;
  } finally {
    const history = await env.DB.prepare(
      "SELECT value FROM sync_state WHERE key='sync_history'",
    ).first<string>('value');
    const entry = {
      at: Math.floor(Date.now() / 1000),
      days: options.lookbackDays ?? 90,
      messages: summary?.messagesSynced ?? 0,
      errors: summary ? summary.errors.length : 1,
      channels: summary?.channelsSynced ?? 0,
    };
    await setSyncState(
      env,
      'sync_history',
      JSON.stringify([entry, ...JSON.parse(history || '[]')].slice(0, 10)),
    );
  }
}

async function runSync(
  env: Env,
  options: { lookbackDays?: number; channelId?: string } = {},
): Promise<SyncResult> {
  const token = env.SLACK_BOT_TOKEN;
  if (!token) {
    throw new Error('SLACK_BOT_TOKEN is not configured.');
  }

  const lookbackDays = Math.max(
    1,
    Math.min(90, options.lookbackDays ?? Number(env.SYNC_LOOKBACK_DAYS || 90)),
  );
  const oldestTs = String(Math.floor(Date.now() / 1000) - lookbackDays * 86400);

  const result: SyncResult = {
    channelsSynced: 0,
    usersSynced: 0,
    messagesSynced: 0,
    repliesSynced: 0,
    errors: [],
  };

  // 1. Sync users
  let userCursor = '';
  do {
    const resp = await slackApiCall<{
      members?: Record<string, unknown>[];
      response_metadata?: { next_cursor?: string };
    }>(token, 'users.list', { limit: 200, cursor: userCursor || undefined });
    for (const u of resp.members || []) {
      await upsertUser(env, u);
      result.usersSynced++;
    }
    userCursor = resp.response_metadata?.next_cursor || '';
  } while (userCursor);

  // 2. Sync channels
  const channelsToSync: Record<string, unknown>[] = [];
  if (options.channelId) {
    const info = await slackApiCall<{ channel: Record<string, unknown> }>(
      token,
      'conversations.info',
      { channel: options.channelId },
    );
    if (info.channel) channelsToSync.push(info.channel);
  } else {
    let chCursor = '';
    do {
      const resp = await slackApiCall<{
        channels?: Record<string, unknown>[];
        response_metadata?: { next_cursor?: string };
      }>(token, 'conversations.list', {
        types: 'public_channel,private_channel',
        exclude_archived: 0,
        limit: 200,
        cursor: chCursor || undefined,
      });
      for (const ch of resp.channels || []) {
        const id = String(ch.id || '');
        if (!id || !ch.is_member || !isChannelAllowed(env, id)) continue;
        channelsToSync.push(ch);
      }
      chCursor = resp.response_metadata?.next_cursor || '';
    } while (chCursor);
  }

  const paused = await pausedChannels(env);
  for (const ch of channelsToSync) {
    const chId = String(ch.id || '');
    if (paused.includes(chId) || !isChannelAllowed(env, chId)) continue;
    await upsertChannel(env, ch);
    result.channelsSynced++;

    try {
      let msgCursor = '';
      do {
        const history = await slackApiCall<{
          messages?: Record<string, unknown>[];
          response_metadata?: { next_cursor?: string };
        }>(token, 'conversations.history', {
          channel: chId,
          oldest: oldestTs,
          limit: 200,
          cursor: msgCursor || undefined,
        });

        for (const msg of history.messages || []) {
          await upsertMessage(env, chId, msg, null);
          result.messagesSynced++;

          const replyCount = Number(msg.reply_count || 0);
          const parentTs = typeof msg.ts === 'string' ? msg.ts : '';
          if (replyCount > 0 && parentTs) {
            let replyCursor = '';
            do {
              const repliesResp = await slackApiCall<{
                messages?: Record<string, unknown>[];
                response_metadata?: { next_cursor?: string };
              }>(token, 'conversations.replies', {
                channel: chId,
                ts: parentTs,
                limit: 200,
                cursor: replyCursor || undefined,
              });
              for (const rep of repliesResp.messages || []) {
                if (rep.ts === parentTs) continue;
                await upsertMessage(env, chId, rep, null);
                result.repliesSynced++;
              }
              replyCursor = repliesResp.response_metadata?.next_cursor || '';
            } while (replyCursor);
          }
        }

        msgCursor = history.response_metadata?.next_cursor || '';
      } while (msgCursor);
    } catch (err) {
      result.errors.push(`${chId}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  if (!result.errors.length && result.channelsSynced)
    await setSyncState(env, 'last_sync_at', String(Math.floor(Date.now() / 1000)));
  await setSyncState(env, 'mode', 'live');
  return result;
}
