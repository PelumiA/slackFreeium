-- Slack Freeium D1 Schema

CREATE TABLE IF NOT EXISTS channels (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  topic TEXT NOT NULL DEFAULT '',
  purpose TEXT NOT NULL DEFAULT '',
  is_private INTEGER NOT NULL DEFAULT 0,
  is_archived INTEGER NOT NULL DEFAULT 0,
  is_member INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  display_name TEXT NOT NULL,
  real_name TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL DEFAULT '',
  avatar_url TEXT NOT NULL DEFAULT '',
  is_bot INTEGER NOT NULL DEFAULT 0,
  color TEXT NOT NULL DEFAULT '#4A154B',
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS messages (
  channel_id TEXT NOT NULL,
  ts TEXT NOT NULL,
  ts_num REAL NOT NULL,
  user_id TEXT,
  username TEXT,
  text TEXT NOT NULL DEFAULT '',
  thread_ts TEXT,
  subtype TEXT,
  reply_count INTEGER NOT NULL DEFAULT 0,
  latest_reply TEXT,
  edited_ts TEXT,
  is_deleted INTEGER NOT NULL DEFAULT 0,
  files_json TEXT NOT NULL DEFAULT '[]',
  attachments_json TEXT NOT NULL DEFAULT '[]',
  r2_key TEXT,
  raw_json TEXT,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (channel_id, ts)
);

CREATE INDEX IF NOT EXISTS idx_messages_channel_ts
  ON messages (channel_id, ts_num DESC);

CREATE INDEX IF NOT EXISTS idx_messages_thread
  ON messages (channel_id, thread_ts, ts_num ASC)
  WHERE thread_ts IS NOT NULL;

CREATE TABLE IF NOT EXISTS reactions (
  channel_id TEXT NOT NULL,
  message_ts TEXT NOT NULL,
  emoji TEXT NOT NULL,
  user_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (channel_id, message_ts, emoji, user_id)
);

CREATE INDEX IF NOT EXISTS idx_reactions_message
  ON reactions (channel_id, message_ts);

CREATE TABLE IF NOT EXISTS files (
  id TEXT PRIMARY KEY,
  channel_id TEXT NOT NULL,
  message_ts TEXT NOT NULL,
  name TEXT NOT NULL,
  mimetype TEXT NOT NULL DEFAULT 'application/octet-stream',
  size INTEGER NOT NULL DEFAULT 0,
  r2_key TEXT,
  slack_url TEXT,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS sync_state (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

-- Full-text search index (manually synchronized by Worker for portability across D1 versions)
CREATE VIRTUAL TABLE IF NOT EXISTS messages_fts USING fts5(
  channel_id UNINDEXED,
  ts UNINDEXED,
  text,
  tokenize = 'porter unicode61'
);
