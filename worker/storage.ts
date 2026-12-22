import type { Env, SlackFileMeta } from './types';

const AVATAR_PALETTE = [
  '#611F69',
  '#1264A3',
  '#2BAC76',
  '#E01E5A',
  '#D97706',
  '#4F46E5',
  '#0E7490',
  '#9333EA',
];

const MAX_ARCHIVE_FILE_BYTES = 20 * 1024 * 1024; // 20 MB cap for Worker memory safety

export function pickColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return AVATAR_PALETTE[hash % AVATAR_PALETTE.length];
}

export function getAllowedChannels(env: Env): Set<string> | null {
  const raw = (env.CHANNEL_ALLOWLIST || '').trim();
  if (!raw) return null;
  const ids = raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return ids.length > 0 ? new Set(ids) : null;
}

export function isChannelAllowed(env: Env, channelId: string): boolean {
  const allow = getAllowedChannels(env);
  return allow === null || allow.has(channelId);
}

function toIsoDateFromTs(ts: string): string {
  const secs = Number(ts.split('.')[0]);
  const date = Number.isFinite(secs) ? new Date(secs * 1000) : new Date();
  return date.toISOString().slice(0, 10);
}

function sanitizeFileName(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120) || 'file';
}

export async function archiveRawEventToR2(
  env: Env,
  channelId: string,
  ts: string,
  eventId: string,
  payload: unknown
): Promise<string | null> {
  if (!env.ARCHIVE_BUCKET) return null;
  const datePart = toIsoDateFromTs(ts);
  const safeEvent = eventId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const key = `raw/channel=${channelId}/date=${datePart}/${ts}-${safeEvent}.json`;
  await env.ARCHIVE_BUCKET.put(key, JSON.stringify(payload), {
    httpMetadata: { contentType: 'application/json' },
  });
  return key;
}

export async function mirrorFilesToR2(
  env: Env,
  channelId: string,
  messageTs: string,
  rawFiles: unknown[]
): Promise<SlackFileMeta[]> {
  const shouldDownload =
    Boolean(env.ARCHIVE_BUCKET) &&
    Boolean(env.SLACK_BOT_TOKEN) &&
    (env.ARCHIVE_FILES || 'true').toLowerCase() !== 'false';

  const now = Math.floor(Date.now() / 1000);
  const metas: SlackFileMeta[] = [];

  for (const item of rawFiles) {
    if (!item || typeof item !== 'object') continue;
    const f = item as Record<string, unknown>;
    const id = String(f.id || '');
    if (!id) continue;
    const name = String(f.name || f.title || id);
    const mimetype = String(f.mimetype || 'application/octet-stream');
    const size = Number(f.size || 0);
    const downloadUrl =
      typeof f.url_private_download === 'string'
        ? f.url_private_download
        : typeof f.url_private === 'string'
          ? f.url_private
          : undefined;

    let r2Key: string | null = null;

    if (shouldDownload && downloadUrl && size <= MAX_ARCHIVE_FILE_BYTES) {
      const existing = await env.DB.prepare('SELECT r2_key FROM files WHERE id = ?')
        .bind(id)
        .first<{ r2_key: string | null }>();
      if (existing?.r2_key) {
        r2Key = existing.r2_key;
      } else {
        try {
          const resp = await fetch(downloadUrl, {
            headers: { Authorization: `Bearer ${env.SLACK_BOT_TOKEN}` },
          });
          if (resp.ok && resp.body) {
            r2Key = `files/${id}/${sanitizeFileName(name)}`;
            await env.ARCHIVE_BUCKET!.put(r2Key, resp.body, {
              httpMetadata: { contentType: mimetype },
            });
          }
        } catch (err) {
          console.error(`Failed to mirror file ${id} to R2:`, err);
        }
      }
    }

    await env.DB.prepare(
      `INSERT INTO files (id, channel_id, message_ts, name, mimetype, size, r2_key, slack_url, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         name = excluded.name,
         mimetype = excluded.mimetype,
         size = excluded.size,
         r2_key = COALESCE(excluded.r2_key, files.r2_key),
         slack_url = COALESCE(excluded.slack_url, files.slack_url)`
    )
      .bind(id, channelId, messageTs, name, mimetype, size, r2Key, downloadUrl ?? null, now)
      .run();

    metas.push({
      id,
      name,
      title: typeof f.title === 'string' ? f.title : undefined,
      mimetype,
      size,
      r2_key: r2Key,
    });
  }

  return metas;
}

export async function upsertChannel(
  env: Env,
  ch: Record<string, unknown>
): Promise<void> {
  const id = String(ch.id || '');
  if (!id) return;
  const now = Math.floor(Date.now() / 1000);
  const topicObj = (ch.topic as Record<string, unknown> | undefined) || {};
  const purposeObj = (ch.purpose as Record<string, unknown> | undefined) || {};
  const name = String(ch.name || id);
  const topic = typeof topicObj.value === 'string' ? topicObj.value : String(ch.topic_value || '');
  const purpose =
    typeof purposeObj.value === 'string' ? purposeObj.value : String(ch.purpose_value || '');
  const isPrivate = ch.is_private ? 1 : 0;
  const isArchived = ch.is_archived ? 1 : 0;
  const isMember = ch.is_member ? 1 : 0;

  await env.DB.prepare(
    `INSERT INTO channels (id, name, topic, purpose, is_private, is_archived, is_member, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       name = excluded.name,
       topic = CASE WHEN excluded.topic != '' THEN excluded.topic ELSE channels.topic END,
       purpose = CASE WHEN excluded.purpose != '' THEN excluded.purpose ELSE channels.purpose END,
       is_private = excluded.is_private,
       is_archived = excluded.is_archived,
       is_member = MAX(channels.is_member, excluded.is_member),
       updated_at = excluded.updated_at`
  )
    .bind(id, name, topic, purpose, isPrivate, isArchived, isMember, now)
    .run();
}

export async function upsertUser(env: Env, u: Record<string, unknown>): Promise<void> {
  const id = String(u.id || '');
  if (!id) return;
  const now = Math.floor(Date.now() / 1000);
  const profile = (u.profile as Record<string, unknown> | undefined) || {};
  const name = String(u.name || id);
  const realName = String(u.real_name || profile.real_name || name);
  const displayName = String(profile.display_name || realName || name);
  const title = String(profile.title || '');
  const avatarUrl = String(profile.image_72 || profile.image_48 || profile.image_32 || '');
  const isBot = u.is_bot ? 1 : 0;
  const color = pickColor(id);

  await env.DB.prepare(
    `INSERT INTO users (id, name, display_name, real_name, title, avatar_url, is_bot, color, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       name = excluded.name,
       display_name = excluded.display_name,
       real_name = excluded.real_name,
       title = excluded.title,
       avatar_url = excluded.avatar_url,
       is_bot = excluded.is_bot,
       updated_at = excluded.updated_at`
  )
    .bind(id, name, displayName, realName, title, avatarUrl, isBot, color, now)
    .run();
}

export async function refreshFtsRow(
  env: Env,
  channelId: string,
  ts: string,
  text: string,
  isDeleted: boolean
): Promise<void> {
  await env.DB.prepare('DELETE FROM messages_fts WHERE channel_id = ? AND ts = ?')
    .bind(channelId, ts)
    .run();
  if (!isDeleted && text.trim().length > 0) {
    await env.DB.prepare('INSERT INTO messages_fts (channel_id, ts, text) VALUES (?, ?, ?)')
      .bind(channelId, ts, text)
      .run();
  }
}

export async function recomputeThreadStats(
  env: Env,
  channelId: string,
  threadTs: string
): Promise<void> {
  const stats = await env.DB.prepare(
    `SELECT COUNT(*) AS cnt, MAX(ts) AS latest
     FROM messages
     WHERE channel_id = ? AND thread_ts = ? AND ts != ? AND is_deleted = 0`
  )
    .bind(channelId, threadTs, threadTs)
    .first<{ cnt: number; latest: string | null }>();

  await env.DB.prepare(
    `UPDATE messages
     SET reply_count = ?, latest_reply = ?
     WHERE channel_id = ? AND ts = ?`
  )
    .bind(Number(stats?.cnt || 0), stats?.latest ?? null, channelId, threadTs)
    .run();
}

export async function upsertMessage(
  env: Env,
  channelId: string,
  msg: Record<string, unknown>,
  r2Key: string | null = null
): Promise<void> {
  const ts = String(msg.ts || '');
  if (!ts) return;
  const tsNum = Number(ts);
  if (!Number.isFinite(tsNum)) return;

  const userId = typeof msg.user === 'string' ? msg.user : null;
  const username =
    typeof msg.username === 'string'
      ? msg.username
      : typeof (msg.bot_profile as Record<string, unknown> | undefined)?.name === 'string'
        ? String((msg.bot_profile as Record<string, unknown>).name)
        : null;
  const text = typeof msg.text === 'string' ? msg.text : '';
  const rawThreadTs = typeof msg.thread_ts === 'string' ? msg.thread_ts : null;
  const threadTs = rawThreadTs && rawThreadTs !== ts ? rawThreadTs : null;
  const subtype = typeof msg.subtype === 'string' ? msg.subtype : null;
  const replyCount = Number(msg.reply_count || 0);
  const latestReply = typeof msg.latest_reply === 'string' ? msg.latest_reply : null;
  const editedObj = msg.edited as Record<string, unknown> | undefined;
  const editedTs = typeof editedObj?.ts === 'string' ? editedObj.ts : null;
  const rawFiles = Array.isArray(msg.files) ? msg.files : [];
  const rawAttachments = Array.isArray(msg.attachments) ? msg.attachments : [];

  const fileMetas = rawFiles.length > 0 ? await mirrorFilesToR2(env, channelId, ts, rawFiles) : [];
  const filesJson = JSON.stringify(fileMetas);
  const attachmentsJson = JSON.stringify(rawAttachments);
  const now = Math.floor(Date.now() / 1000);

  await env.DB.prepare(
    `INSERT INTO messages (
       channel_id, ts, ts_num, user_id, username, text, thread_ts, subtype,
       reply_count, latest_reply, edited_ts, is_deleted, files_json,
       attachments_json, r2_key, raw_json, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?)
     ON CONFLICT(channel_id, ts) DO UPDATE SET
       text = excluded.text,
       user_id = COALESCE(excluded.user_id, messages.user_id),
       username = COALESCE(excluded.username, messages.username),
       thread_ts = COALESCE(excluded.thread_ts, messages.thread_ts),
       reply_count = MAX(messages.reply_count, excluded.reply_count),
       latest_reply = COALESCE(excluded.latest_reply, messages.latest_reply),
       edited_ts = COALESCE(excluded.edited_ts, messages.edited_ts),
       is_deleted = 0,
       files_json = CASE WHEN excluded.files_json != '[]' THEN excluded.files_json ELSE messages.files_json END,
       attachments_json = CASE WHEN excluded.attachments_json != '[]' THEN excluded.attachments_json ELSE messages.attachments_json END,
       r2_key = COALESCE(excluded.r2_key, messages.r2_key),
       raw_json = COALESCE(excluded.raw_json, messages.raw_json),
       updated_at = excluded.updated_at`
  )
    .bind(
      channelId,
      ts,
      tsNum,
      userId,
      username,
      text,
      threadTs,
      subtype,
      replyCount,
      latestReply,
      editedTs,
      filesJson,
      attachmentsJson,
      r2Key,
      env.ARCHIVE_BUCKET ? null : JSON.stringify(msg),
      now
    )
    .run();

  await refreshFtsRow(env, channelId, ts, text, false);

  // Sync reactions bundled on conversations.history / replies responses
  if (Array.isArray(msg.reactions)) {
    for (const r of msg.reactions) {
      if (!r || typeof r !== 'object') continue;
      const rx = r as Record<string, unknown>;
      const emoji = typeof rx.name === 'string' ? rx.name : '';
      const users = Array.isArray(rx.users) ? rx.users : [];
      if (!emoji) continue;
      for (const uid of users) {
        if (typeof uid !== 'string') continue;
        await addReaction(env, channelId, ts, emoji, uid);
      }
    }
  }

  if (threadTs) {
    await recomputeThreadStats(env, channelId, threadTs);
  }
}

export async function markMessageDeleted(
  env: Env,
  channelId: string,
  ts: string
): Promise<void> {
  const existing = await env.DB.prepare(
    'SELECT thread_ts FROM messages WHERE channel_id = ? AND ts = ?'
  )
    .bind(channelId, ts)
    .first<{ thread_ts: string | null }>();

  const now = Math.floor(Date.now() / 1000);
  await env.DB.prepare(
    'UPDATE messages SET is_deleted = 1, text = \'\', updated_at = ? WHERE channel_id = ? AND ts = ?'
  )
    .bind(now, channelId, ts)
    .run();

  await refreshFtsRow(env, channelId, ts, '', true);

  if (existing?.thread_ts) {
    await recomputeThreadStats(env, channelId, existing.thread_ts);
  }
}

export async function addReaction(
  env: Env,
  channelId: string,
  messageTs: string,
  emoji: string,
  userId: string
): Promise<void> {
  const now = Math.floor(Date.now() / 1000);
  await env.DB.prepare(
    `INSERT OR IGNORE INTO reactions (channel_id, message_ts, emoji, user_id, created_at)
     VALUES (?, ?, ?, ?, ?)`
  )
    .bind(channelId, messageTs, emoji, userId, now)
    .run();
}

export async function removeReaction(
  env: Env,
  channelId: string,
  messageTs: string,
  emoji: string,
  userId: string
): Promise<void> {
  await env.DB.prepare(
    `DELETE FROM reactions WHERE channel_id = ? AND message_ts = ? AND emoji = ? AND user_id = ?`
  )
    .bind(channelId, messageTs, emoji, userId)
    .run();
}

export async function setSyncState(env: Env, key: string, value: string): Promise<void> {
  const now = Math.floor(Date.now() / 1000);
  await env.DB.prepare(
    `INSERT INTO sync_state (key, value, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
  )
    .bind(key, value, now)
    .run();
}
