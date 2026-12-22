# Slack Freeium

Archive selected Slack channels permanently on **Cloudflare's free tier** and browse them in a clean, read-only Slack-like web UI with full-text search, threads, reactions, and optional file mirroring.

> **Important Slack Free-plan note:** Slack hides messages older than 90 days from both its UI *and* the Web API (`conversations.history` / `conversations.replies`) and deletes data older than 1 year on a rolling basis. Slack Freeium backfills the **last 90 days** and captures **every new message in real time** via the Events API so you keep your own history forever.

---

## Architecture (Free Tier)

- **Cloudflare Worker** (`worker/`) — single deployment serving both the REST API, the Slack Events webhook, a daily safety-net Cron Trigger, and the compiled React SPA (`dist/`).
- **Cloudflare D1** (free: 5 GB storage, 5M reads/day) — normalized channels, users, messages, reactions, files, and an **FTS5** full-text search index.
- **Cloudflare R2** *(optional, free: 10 GB/mo, $0 egress)* — immutable raw event JSON archive and mirrored Slack file attachments. *(Note: Cloudflare requires a payment method on file to enable R2, even within the free tier. The app works completely fine on D1 alone until you turn R2 on.)*
- **React + Vite + Tailwind CSS v4** (`src/`) — Slack-like UI with deep aubergine sidebar, light/dark canvas toggle, grouped messages, mrkdwn formatting, thread drawer, and `Ctrl+K` / `Cmd+K` search.

---

## 1. Local Preview (with Demo Data)

```bash
npm install
npm run db:migrate:local
npm run db:seed:local
npm run dev:worker
```

Open `http://127.0.0.1:8787` to browse the sample channels, threads, reactions, and search.

---

## 2. Create Your Cloudflare Resources

```bash
# Authenticate Wrangler
npx wrangler login

# Create the D1 database
npx wrangler d1 create slack-freeium
```

Copy the printed `database_id` into `wrangler.jsonc`, then run the migration:

```bash
npm run db:migrate:remote
```

*(Optional)* Enable R2 to archive raw event payloads and uploaded files:

```bash
npx wrangler r2 bucket create slack-freeium-archive
```

Then uncomment the `r2_buckets` block in `wrangler.jsonc`.

---

## 3. Configure Secrets & Deploy

```bash
npx wrangler secret put SLACK_BOT_TOKEN       # xoxb-...
npx wrangler secret put SLACK_SIGNING_SECRET  # from Slack Basic Information
npx wrangler secret put APP_PASSWORD          # optional password gate for the web UI
npx wrangler secret put SESSION_SECRET        # optional random string for cookie signing

npm run deploy
```

Note your deployed Worker URL (e.g. `https://slack-freeium.<your-subdomain>.workers.dev`).

---

## 4. Create the Slack App

1. Go to [api.slack.com/apps](https://api.slack.com/apps) → **Create New App → From scratch**.
   - Keep it as an **internal app** installed only in your workspace (exempt from Slack's non-Marketplace rate caps).
2. **OAuth & Permissions → Bot Token Scopes**:
   - `channels:read`, `channels:history`
   - `groups:read`, `groups:history` *(for private channels you invite the bot into)*
   - `users:read`
   - `files:read` *(optional, for mirroring attachments to R2)*
3. **Install to Workspace** → copy the **Bot User OAuth Token** (`xoxb-...`).
4. **Basic Information** → copy the **Signing Secret**.
5. **Event Subscriptions → Enable Events**:
   - Request URL: `https://<your-worker-url>/api/slack/events`
   - Subscribe to bot events:
     - `message.channels`
     - `message.groups` *(if archiving private channels)*
     - `reaction_added`, `reaction_removed`
     - `channel_rename`, `channel_created`, `channel_archive`, `channel_unarchive`
     - `user_change`, `team_join`
6. **Save Changes**, then in Slack run `/invite @YourBotName` inside each channel you want to archive.

---

## 5. Run Your Initial 90-Day Backfill

Open your deployed web app → click **Storage & Sync** in the sidebar footer → **Sync Last 90 Days**.

Or trigger it from the CLI:

```bash
curl -X POST https://<your-worker-url>/api/admin/sync \
  -H "Authorization: Bearer YOUR_APP_PASSWORD" \
  -H "Content-Type: application/json" \
  -d '{"lookbackDays": 90}'
```

A daily Cron Trigger (`0 4 * * *` UTC) also checks the last 3 days automatically to recover anything missed during brief downtime.

---

## Optional Configuration (`wrangler.jsonc` `vars`)

| Variable | Default | Description |
| :--- | :--- | :--- |
| `WORKSPACE_NAME` | `Slack Freeium` | Title displayed in the sidebar and login screen |
| `ARCHIVE_FILES` | `"true"` | Set `"false"` to skip downloading attachments into R2 |
| `CHANNEL_ALLOWLIST` | `""` | Comma-separated channel IDs (`C01...,C02...`) to restrict archiving |
| `SYNC_LOOKBACK_DAYS` | `"90"` | Default backfill window (Slack Free max is `90`) |
