export interface Env {
  ASSETS: Fetcher;
  DB: D1Database;
  ARCHIVE_BUCKET?: R2Bucket;

  // Vars (wrangler.jsonc)
  WORKSPACE_NAME?: string;
  ARCHIVE_FILES?: string;
  CHANNEL_ALLOWLIST?: string;
  SYNC_LOOKBACK_DAYS?: string;

  // Secrets (.dev.vars locally, `wrangler secret put` in prod)
  SLACK_BOT_TOKEN?: string;
  SLACK_SIGNING_SECRET?: string;
  APP_PASSWORD?: string;
  SESSION_SECRET?: string;
}

export interface ChannelRow {
  id: string;
  name: string;
  topic: string;
  purpose: string;
  is_private: number;
  is_archived: number;
  is_member: number;
  updated_at: number;
}

export interface UserRow {
  id: string;
  name: string;
  display_name: string;
  real_name: string;
  title: string;
  avatar_url: string;
  is_bot: number;
  color: string;
  updated_at: number;
}

export interface MessageRow {
  channel_id: string;
  ts: string;
  ts_num: number;
  user_id: string | null;
  username: string | null;
  text: string;
  thread_ts: string | null;
  subtype: string | null;
  reply_count: number;
  latest_reply: string | null;
  edited_ts: string | null;
  is_deleted: number;
  files_json: string;
  attachments_json: string;
  r2_key: string | null;
  raw_json: string | null;
  updated_at: number;
}

export interface SlackFileMeta {
  id: string;
  name: string;
  title?: string;
  mimetype: string;
  size: number;
  url_private_download?: string;
  url_private?: string;
  r2_key?: string | null;
}

export interface ReactionSummary {
  emoji: string;
  count: number;
  users: string[];
}

export interface ApiMessage {
  channelId: string;
  ts: string;
  tsNum: number;
  userId: string | null;
  username: string | null;
  text: string;
  threadTs: string | null;
  subtype: string | null;
  replyCount: number;
  latestReply: string | null;
  editedTs: string | null;
  isDeleted: boolean;
  files: SlackFileMeta[];
  attachments: unknown[];
  reactions: ReactionSummary[];
}

export interface SlackEventPayload {
  type: string;
  challenge?: string;
  event_id?: string;
  event_time?: number;
  event?: Record<string, unknown>;
}
