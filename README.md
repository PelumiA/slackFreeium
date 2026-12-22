# Slack Freeium

Archive selected Slack channels permanently on **Cloudflare's free tier** and browse them in a clean, read-only Slack-like web UI with full-text search, threads, reactions, and optional file mirroring.

> **Important Slack Free-plan note:** Slack hides messages older than 90 days from both its UI *and* the Web API (`conversations.history` / `conversations.replies`) and deletes data older than 1 year on a rolling basis. Slack Freeium backfills the **last 90 days** and captures **every new message in real time** via the Events API so you keep your own history forever.

---

## Architecture (Free Tier)

- **Cloudflare Worker** (`worker/`) — single deployment serving the REST API, Slack Events webhook, daily safety-net Cron Trigger, and compiled React SPA (`dist/`).
- **Cloudflare D1** *(free: 5 GB storage, 5M reads/day)* — stores channels, users, messages, reactions, files metadata, and an **FTS5** full-text search index.
- **Cloudflare R2** *(optional — free: 10 GB/mo, $0 egress)* — stores immutable raw Slack event JSON payloads and mirrored file attachments. *(Cloudflare requires a payment method on file to activate R2, even within the free tier. Everything works on D1 alone until you enable it.)*
- **React + Vite + Tailwind CSS v4** (`src/`) — Slack-like UI with aubergine sidebar, light/dark canvas toggle, grouped messages, mrkdwn formatting, thread drawer, and `Ctrl+K` / `Cmd+K` channel switching.

---

## Quick Start (Guided Setup)

The fastest way to get up and running is the interactive setup script:

```bash
git clone https://github.com/PelumiA/slackFreeium.git
cd slackFreeium
npm install
npm run setup
```

`npm run setup` walks you through every step in order (and pauses wherever you need to finish something in a browser):

1. **Connect to Cloudflare** — runs `npx wrangler login` if you aren't signed in yet.
2. **Create & migrate D1 database** — creates `slack-freeium` (or reuses it if it exists), writes the `database_id` into `wrangler.jsonc`, and applies `migrations/0001_init.sql`.
3. **Pause for R2 storage (optional)** — gives you a chance to open **Cloudflare Dashboard → R2 Object Storage**, add a payment method to activate the free 10 GB/mo tier, then creates `slack-freeium-archive` and uncomments `r2_buckets` in `wrangler.jsonc`. You can also type `skip` and run `npm run setup:r2` later.
4. **Deploy the Worker** — publishes your app and prints your live `https://slack-freeium.<subdomain>.workers.dev` URL (needed before creating the Slack app so Event Subscriptions verification succeeds immediately).
5. **Slack App & secrets** — prints ready-to-paste JSON with the deployed request URL using [slack-app-manifest.json](./slack-app-manifest.json), then prompts for `SLACK_BOT_TOKEN`, `SLACK_SIGNING_SECRET`, and `APP_PASSWORD` (and auto-generates a random `SESSION_SECRET`).
6. **Optional custom domain** — if you already own a domain, offers to attach it right in `wrangler.jsonc` and redeploy.

### Standalone Setup Commands

You can also run any step by itself later:

| Command | What it does |
| :--- | :--- |
| `npm run setup` | Full guided setup from login through deploy |
| `npm run setup:r2` | Enable R2, create the bucket, uncomment in `wrangler.jsonc`, and redeploy |
| `npm run setup:secrets` | Upload/rotate `SLACK_BOT_TOKEN`, `SLACK_SIGNING_SECRET`, and `APP_PASSWORD` |
| `npm run setup:domain` | Add a custom domain route to `wrangler.jsonc` and redeploy |

---

## Creating the Slack App (Fastest Way: Manifest)

1. Go to [api.slack.com/apps](https://api.slack.com/apps) → **Create New App → From a manifest**.
2. Pick your workspace and paste the contents of [slack-app-manifest.json](./slack-app-manifest.json).
3. Replace `https://REPLACE_WITH_YOUR_WORKER_URL/api/slack/events` with your live Worker URL (or custom domain):
   ```text
   https://<your-worker-url>/api/slack/events
   ```
4. Click **Create** → **Install to Workspace**.
5. Copy these two values (paste them when `npm run setup` or `npm run setup:secrets` asks):
   - **OAuth & Permissions → Bot User OAuth Token** (`xoxb-...`)
   - **Basic Information → Signing Secret**
6. Run `npm run join:all` with `SLACK_BOT_TOKEN` in your environment to join all visible, active public channels. Existing installs must add the `channels:join` bot scope and reinstall first. Rerun for new channels. Private channels require individual invites. To select channels manually, invite the bot into only the channels you want to archive:
   ```text
   /invite @Slack Freeium
   ```
7. Open your web app → **Storage & Sync → Sync Last 90 Days**.

> **Why an internal app?** Installing the app only in your own workspace keeps it exempt from Slack's strict non-Marketplace rate caps on `conversations.history` (1 req/min, 15 messages/call).

---

## Using the archive

- Press **Ctrl+K** or **Cmd+K** to switch channels with the arrow keys and Enter. Star a channel to pin it. Click a group heading to collapse it.
- Search by text, sender, channel, date range or attachments. Select a result to load the surrounding conversation. Use the calendar to jump to a day or **Back to latest** to return.
- Hover over a message or use its touch controls to copy text, share an archive link or open a thread. Recipients need access to this archive.
- **Settings → General** saves the display name, theme, spacing and time format in this browser, along with pins and reading positions.
- **Settings → Slack** tests the bot token and lists channels. Confirm public channel joins, then run a sync. Private channels need direct invitations. Pausing skips incoming messages, reactions and backfills without removing existing data. A later sync can import messages from the paused period. The Worker allowlist still applies.
- Slack management requires a password-protected archive. Anyone signed in with the shared archive password can manage channels. Only share it with trusted operators.
- **Settings → Storage & Sync** shows D1 size, indexed file sizes and the last ten sync runs recorded since this update. Indexed bytes exclude raw events and are not a billing estimate.

## Resume skipped setup

Open **Settings** (the wrench beside Storage & Sync). In the original project directory on the same computer, run `npm run setup:local`. Choose **Run locally** for a task, confirm on the local page, then follow the terminal prompts. The launcher listens only on 127.0.0.1:47831 and exits after one task or ten idle minutes. You can also run the individual commands shown in Settings directly.

## Using Your Own Domain

Already using a workers.dev address? Attach the new hostname to the **same Worker**. No data migration or DNS redirect is needed. Use an unused hostname in an active Cloudflare zone in the same account. Check that your archive password or access policy protects both addresses.

If you already own a domain (e.g. `yourdomain.com`) and want Slack Freeium at `slack.yourdomain.com`:

### A. If your domain's DNS is already on Cloudflare
**Easiest (Dashboard):**
1. Open **Cloudflare Dashboard → Workers & Pages → `slack-freeium` → Settings → Domains & Routes**.
2. Click **Add → Custom Domain** and enter `slack.yourdomain.com`.
3. Cloudflare automatically creates the DNS record and TLS certificate (usually live within 1–2 minutes).

**Or via Wrangler (`npm run setup:domain`):**
Run `npm run setup:domain`, enter the hostname, and approve redeployment. The wizard keeps workers.dev active unless explicitly configured otherwise. For manual configuration, add the following to `wrangler.jsonc` and run `npm run deploy`:
```jsonc
"workers_dev": true,
"routes": [
  {
    "pattern": "slack.yourdomain.com",
    "custom_domain": true
  }
]
```

### B. If your domain is registered somewhere else (Namecheap, GoDaddy, Route 53, etc.)
1. Log in to [dash.cloudflare.com](https://dash.cloudflare.com) → **Add a domain** → pick the **Free** plan.
2. Cloudflare will show you two nameservers (e.g. `aria.ns.cloudflare.com`, `bob.ns.cloudflare.com`).
3. Update your domain's nameservers at your registrar to those two values (your existing DNS records are imported automatically).
4. Once Cloudflare shows the domain as **Active**, follow step **A** above.

> **Don't forget:** Open the new HTTPS address and verify that the archive loads. Then update your Slack App's **Event Subscriptions → Request URL** to `https://slack.yourdomain.com/api/slack/events`. Wait for **Verified** and save changes.

---

## Local Preview & Demo Data

Want to try the UI before connecting Slack?

```bash
npm install
npm run db:migrate:local
npm run db:seed:local
npm run dev:worker
```

Open `http://127.0.0.1:8787` to explore the sample channels, threads, reactions, and `Ctrl+K` channel switching.

### Removing Demo Data

Whenever you're ready to switch to real Slack messages, click **Remove Demo Data** (two-step confirmation) in either:
- The amber **demo preview banner** at the top of the app, **or**
- The **Storage & Sync** modal in the bottom-left corner.

*(Safety check: the backend `POST /api/admin/clear-demo` endpoint only deletes data while `sync_state.mode` is `demo`, so it refuses to wipe a live workspace archive.)*

---

## Manual Setup (Alternative to `npm run setup`)

```bash
# 1. Authenticate & create D1
npx wrangler login
npx wrangler d1 create slack-freeium
# Paste the printed database_id into wrangler.jsonc, then migrate:
npm run db:migrate:remote

# 2. (Optional) After enabling R2 in Cloudflare Dashboard:
npx wrangler r2 bucket create slack-freeium-archive
# Uncomment the r2_buckets block in wrangler.jsonc

# 3. Deploy to get your live *.workers.dev URL
npm run deploy

# 4. Upload secrets (after creating your Slack app)
npx wrangler secret put SLACK_BOT_TOKEN
npx wrangler secret put SLACK_SIGNING_SECRET
npx wrangler secret put APP_PASSWORD
npx wrangler secret put SESSION_SECRET
```

---

## Optional Configuration (`wrangler.jsonc` `vars`)

| Variable | Default | Description |
| :--- | :--- | :--- |
| `WORKSPACE_NAME` | `Slack Freeium` | Title displayed in the sidebar and login screen |
| `ARCHIVE_FILES` | `"true"` | Set `"false"` to skip downloading attachments into R2 |
| `CHANNEL_ALLOWLIST` | `""` | Comma-separated channel IDs (`C01...,C02...`) to restrict archiving |
| `SYNC_LOOKBACK_DAYS` | `"90"` | Default backfill window (Slack Free max is `90`) |

---

## Daily Maintenance & Public Fork Checklist

- A daily Cron Trigger (`0 4 * * *` UTC) automatically checks the last 3 days of messages to catch anything missed during brief downtime.
- Never commit `.dev.vars` or real tokens (`.dev.vars` is already in `.gitignore`). Production secrets live only in Cloudflare's encrypted secret store.
- Always set `APP_PASSWORD` (or place **Cloudflare Access** in front of the domain) before sharing your archive URL.
