-- Realistic demo data for local preview (run: npm run db:seed:local)

INSERT OR REPLACE INTO users (id, name, display_name, real_name, title, avatar_url, is_bot, color, updated_at) VALUES
  ('U01ALICE', 'alice', 'Alice Chen', 'Alice Chen', 'Staff Engineer', '', 0, '#611F69', 1766350000),
  ('U02MARCUS', 'marcus', 'Marcus Vance', 'Marcus Vance', 'Product Lead', '', 0, '#1264A3', 1766350000),
  ('U03PRIYA', 'priya', 'Priya Patel', 'Priya Patel', 'Design Systems', '', 0, '#2BAC76', 1766350000),
  ('U04DEV', 'devon', 'Devon Brooks', 'Devon Brooks', 'Infra & Ops', '', 0, '#E01E5A', 1766350000),
  ('U05BOT', 'deploybot', 'DeployBot', 'DeployBot', 'Release Automation', '', 1, '#D97706', 1766350000);

INSERT OR REPLACE INTO channels (id, name, topic, purpose, is_private, is_archived, is_member, updated_at) VALUES
  ('C01GENERAL', 'general', 'Team announcements & company-wide updates', 'A place for workspace-wide updates and decisions that should outlive Slack''s 90-day window.', 0, 0, 1, 1766350000),
  ('C02ENG', 'engineering', 'Architecture reviews, incidents, and deploys', 'Engineering discussions, RFC links, and debugging threads.', 0, 0, 1, 1766350000),
  ('C03DESIGN', 'design-crit', 'Feedback on flows, copy, and visual polish', 'Share Figma links and review UI iterations.', 0, 0, 1, 1766350000),
  ('C04OPS', 'ops-private', 'Access reviews & cost tracking', 'Internal infrastructure notes.', 1, 0, 1, 1766350000);

-- Messages in #general (older day + today)
INSERT OR REPLACE INTO messages (channel_id, ts, ts_num, user_id, username, text, thread_ts, subtype, reply_count, latest_reply, edited_ts, is_deleted, files_json, attachments_json, updated_at) VALUES
  ('C01GENERAL', '1766246400.000100', 1766246400.0001, 'U02MARCUS', 'marcus', 'Welcome to the archived view! Everything in this channel is captured via the Slack Events API and stored on Cloudflare D1 (+ optional R2 for raw events and files).', NULL, NULL, 2, '1766246900.000100', NULL, 0, '[]', '[]', 1766246400),
  ('C01GENERAL', '1766246650.000100', 1766246650.0001, 'U01ALICE', 'alice', 'Huge win. We were losing RFC links and outage notes every 90 days on Free.', '1766246400.000100', NULL, 0, NULL, NULL, 0, '[]', '[]', 1766246650),
  ('C01GENERAL', '1766246900.000100', 1766246900.0001, 'U04DEV', 'devon', 'And zero egress fees if we flip on R2 later for attachments :rocket:', '1766246400.000100', NULL, 0, NULL, NULL, 0, '[]', '[]', 1766246900),
  ('C01GENERAL', '1766332800.000100', 1766332800.0001, 'U03PRIYA', 'priya', 'Morning team! Shared the updated Q1 roadmap notes in <#C02ENG|engineering>. Ping <@U01ALICE> if anything looks off.', NULL, NULL, 0, NULL, NULL, 0, '[]', '[]', 1766332800),
  ('C01GENERAL', '1766333100.000100', 1766333100.0001, 'U02MARCUS', 'marcus', 'Quick reminder: search uses SQLite FTS5 so you can hit `Ctrl+K` (or `Cmd+K`) to jump straight to any old thread.', NULL, NULL, 0, NULL, NULL, 0, '[]', '[]', 1766333100);

-- Messages in #engineering
INSERT OR REPLACE INTO messages (channel_id, ts, ts_num, user_id, username, text, thread_ts, subtype, reply_count, latest_reply, edited_ts, is_deleted, files_json, attachments_json, updated_at) VALUES
  ('C02ENG', '1766320000.000100', 1766320000.0001, 'U01ALICE', 'alice', 'Heads up: we switched webhook signature verification to Web Crypto HMAC-SHA256 so the Worker has zero Node polyfills.
```ts
const sig = await crypto.subtle.sign("HMAC", key, bodyBytes);
```', NULL, NULL, 1, '1766320400.000100', '1766320120.000000', 0, '[]', '[]', 1766320120),
  ('C02ENG', '1766320400.000100', 1766320400.0001, 'U04DEV', 'devon', 'Clean. Cold starts dropped under 5ms on the Worker.', '1766320000.000100', NULL, 0, NULL, NULL, 0, '[]', '[]', 1766320400),
  ('C02ENG', '1766328000.000100', 1766328000.0001, 'U05BOT', 'deploybot', ':white_check_mark: Deployed `slack-freeium@0.1.0` to <https://developers.cloudflare.com/workers/|Cloudflare Workers>', NULL, 'bot_message', 0, NULL, NULL, 0, '[]', '[]', 1766328000),
  ('C02ENG', '1766335000.000100', 1766335000.0001, 'U04DEV', 'devon', 'Nightly cron runs at `04:00 UTC` via `conversations.history` to backfill anything missed during a Slack retry window.', NULL, NULL, 0, NULL, NULL, 0, '[]', '[]', 1766335000);

-- Messages in #design-crit
INSERT OR REPLACE INTO messages (channel_id, ts, ts_num, user_id, username, text, thread_ts, subtype, reply_count, latest_reply, edited_ts, is_deleted, files_json, attachments_json, updated_at) VALUES
  ('C03DESIGN', '1766339000.000100', 1766339000.0001, 'U03PRIYA', 'priya', 'For the archive reader UI, keeping consecutive messages from the same author collapsed makes scanning long threads way faster. Also added a light/dark toggle in the sidebar footer.', NULL, NULL, 0, NULL, NULL, 0, '[]', '[]', 1766339000);

-- Messages in #ops-private
INSERT OR REPLACE INTO messages (channel_id, ts, ts_num, user_id, username, text, thread_ts, subtype, reply_count, latest_reply, edited_ts, is_deleted, files_json, attachments_json, updated_at) VALUES
  ('C04OPS', '1766341000.000100', 1766341000.0001, 'U04DEV', 'devon', 'Monthly spend estimate on Cloudflare Free tier:
• Workers: $0 (under 100k req/day)
• D1: $0 (5 GB free)
• R2: $0 (10 GB free, zero egress)
Total: *$0.00/mo*', NULL, NULL, 0, NULL, NULL, 0, '[]', '[]', 1766341000);

-- Reactions
INSERT OR REPLACE INTO reactions (channel_id, message_ts, emoji, user_id, created_at) VALUES
  ('C01GENERAL', '1766246400.000100', 'tada', 'U01ALICE', 1766246420),
  ('C01GENERAL', '1766246400.000100', 'tada', 'U03PRIYA', 1766246450),
  ('C01GENERAL', '1766246400.000100', 'tada', 'U04DEV', 1766246490),
  ('C01GENERAL', '1766246400.000100', 'fire', 'U01ALICE', 1766246500),
  ('C02ENG', '1766320000.000100', '+1', 'U04DEV', 1766320300),
  ('C04OPS', '1766341000.000100', 'white_check_mark', 'U02MARCUS', 1766341200);

-- Populate FTS5 search index
DELETE FROM messages_fts;
INSERT INTO messages_fts (channel_id, ts, text)
SELECT channel_id, ts, text FROM messages WHERE is_deleted = 0;

INSERT OR REPLACE INTO sync_state (key, value, updated_at) VALUES
  ('last_sync_at', '1766341500', 1766341500),
  ('mode', 'demo', 1766341500);
