#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';

const ROOT = path.resolve(import.meta.dirname, '..');
const WRANGLER_PATH = path.join(ROOT, 'wrangler.jsonc');
const isWin = process.platform === 'win32';
const NPX = isWin ? 'npx.cmd' : 'npx';
const NPM = isWin ? 'npm.cmd' : 'npm';

const args = new Set(process.argv.slice(2));
const mode = args.has('--r2-only')
  ? 'r2'
  : args.has('--secrets-only')
    ? 'secrets'
    : args.has('--domain-only')
      ? 'domain'
      : 'all';

const rl = readline.createInterface({ input, output });

function heading(step, title) {
  console.log(`\n\x1b[1;36m=== ${step}: ${title} ===\x1b[0m`);
}

function info(msg) {
  console.log(`  ${msg}`);
}

function ok(msg) {
  console.log(`  \x1b[32m✓\x1b[0m ${msg}`);
}

function warn(msg) {
  console.log(`  \x1b[33m!\x1b[0m ${msg}`);
}

function run(cmd, cmdArgs, options = {}) {
  return spawnSync(cmd, cmdArgs, {
    cwd: ROOT,
    stdio: options.capture ? ['pipe', 'pipe', 'pipe'] : 'inherit',
    encoding: 'utf8',
    shell: isWin,
    ...options,
  });
}

function putSecret(name, value) {
  const res = spawnSync(NPX, ['wrangler', 'secret', 'put', name], {
    cwd: ROOT,
    input: value,
    stdio: ['pipe', 'inherit', 'inherit'],
    encoding: 'utf8',
    shell: isWin,
  });
  if (res.status !== 0) {
    throw new Error(`Failed to set secret ${name}`);
  }
  ok(`Secret ${name} saved to Cloudflare.`);
}

async function askYesNo(question, defaultYes = false) {
  const suffix = defaultYes ? '[Y/n]' : '[y/N]';
  const ans = (await rl.question(`  ${question} ${suffix} `)).trim().toLowerCase();
  if (!ans) return defaultYes;
  return ans === 'y' || ans === 'yes';
}

function readWrangler() {
  return fs.readFileSync(WRANGLER_PATH, 'utf8');
}

function writeWrangler(content) {
  fs.writeFileSync(WRANGLER_PATH, content, 'utf8');
}

async function ensureCloudflareLogin() {
  heading('Step 1', 'Connect to Cloudflare');
  const whoami = run(NPX, ['wrangler', 'whoami'], { capture: true });
  if (whoami.status === 0 && !/not authenticated/i.test(whoami.stdout + whoami.stderr)) {
    ok('Already logged in to Cloudflare.');
    return;
  }
  info('Opening your browser to sign in to Cloudflare (free account works)...');
  const login = run(NPX, ['wrangler', 'login']);
  if (login.status !== 0) {
    throw new Error('Cloudflare login failed. Run `npx wrangler login` manually and retry.');
  }
  ok('Connected to Cloudflare.');
}

async function ensureD1Database() {
  heading('Step 2', 'Create & Migrate D1 Database (Free: 5 GB)');
  let content = readWrangler();

  if (content.includes('REPLACE_WITH_YOUR_D1_DATABASE_ID')) {
    let dbId = null;

    // Reuse existing database if user already created one
    const listRes = run(NPX, ['wrangler', 'd1', 'list', '--json'], { capture: true });
    if (listRes.status === 0) {
      try {
        const dbs = JSON.parse(listRes.stdout);
        const existing = dbs.find((d) => d.name === 'slack-freeium');
        if (existing?.uuid) {
          dbId = existing.uuid;
          ok(`Found existing D1 database "slack-freeium" (${dbId}).`);
        }
      } catch {
        // ignore JSON parse issues and fall through to create
      }
    }

    if (!dbId) {
      info('Creating D1 database "slack-freeium"...');
      const createRes = run(NPX, ['wrangler', 'd1', 'create', 'slack-freeium'], { capture: true });
      const combined = `${createRes.stdout || ''}\n${createRes.stderr || ''}`;
      const match = combined.match(/"database_id"\s*:\s*"([a-f0-9-]+)"/i)
        || combined.match(/database_id\s*=\s*"([a-f0-9-]+)"/i);
      if (!match) {
        console.log(combined);
        throw new Error('Could not parse D1 database_id from wrangler output.');
      }
      dbId = match[1];
      ok(`Created D1 database "slack-freeium" (${dbId}).`);
    }

    content = content.replace('REPLACE_WITH_YOUR_D1_DATABASE_ID', dbId);
    writeWrangler(content);
    ok('Updated wrangler.jsonc with your D1 database_id.');
  } else {
    ok('wrangler.jsonc already has a D1 database_id configured.');
  }

  info('Applying database schema migration to remote D1...');
  const mig = run(NPX, [
    'wrangler',
    'd1',
    'execute',
    'slack-freeium',
    '--remote',
    '--file=./migrations/0001_init.sql',
  ]);
  if (mig.status !== 0) {
    throw new Error('D1 migration failed.');
  }
  ok('Remote D1 schema is up to date.');
}

async function setupR2Bucket() {
  heading('Optional R2', 'Enable R2 Object Storage (Raw Events & File Attachments)');
  let content = readWrangler();

  if (/^\s*"r2_buckets"\s*:/m.test(content)) {
    ok('R2 bucket binding is already enabled in wrangler.jsonc.');
    return;
  }

  info('Cloudflare R2 is free up to 10 GB/month with $0 egress fees.');
  warn('Note: Cloudflare requires a payment method on file to activate R2 (even on free tier).');
  info('Without R2, Slack Freeium still works great using D1 alone for all text & search.');
  console.log('');

  const wantR2 = await askYesNo('Enable and create the R2 bucket now?', false);
  if (!wantR2) {
    info('Skipping R2 for now. You can run `npm run setup:r2` anytime later.');
    return;
  }

  console.log('');
  info('PAUSE: Open https://dash.cloudflare.com -> R2 Object Storage');
  info('and add a payment method to activate R2 if you have not already.');
  const ready = (
    await rl.question('  Press Enter when R2 is active (or type "skip" to continue without R2): ')
  )
    .trim()
    .toLowerCase();

  if (ready === 'skip' || ready === 's' || ready === 'n') {
    info('Skipping R2 for now. You can run `npm run setup:r2` anytime later.');
    return;
  }

  info('Creating R2 bucket "slack-freeium-archive"...');
  const res = run(NPX, ['wrangler', 'r2', 'bucket', 'create', 'slack-freeium-archive'], {
    capture: true,
  });
  const combined = `${res.stdout || ''}\n${res.stderr || ''}`;
  if (res.status !== 0 && !/already exists/i.test(combined)) {
    console.log(combined);
    warn('R2 bucket could not be created yet (make sure R2 is activated in the dashboard).');
    info('Continuing without R2. You can retry later with: npm run setup:r2');
    return;
  }
  ok('R2 bucket "slack-freeium-archive" is ready.');

  const r2CommentedRegex = /  \/\/ "r2_buckets": \[\r?\n  \/\/   \{\r?\n  \/\/     "binding": "ARCHIVE_BUCKET",\r?\n  \/\/     "bucket_name": "slack-freeium-archive"\r?\n  \/\/   \}\r?\n  \/\/ \],/;
  const eol = content.includes('\r\n') ? '\r\n' : '\n';
  const activeBlock = [
    '  "r2_buckets": [',
    '    {',
    '      "binding": "ARCHIVE_BUCKET",',
    '      "bucket_name": "slack-freeium-archive"',
    '    }',
    '  ],',
  ].join(eol);

  if (r2CommentedRegex.test(content)) {
    content = content.replace(r2CommentedRegex, activeBlock);
    writeWrangler(content);
    ok('Uncommented r2_buckets in wrangler.jsonc.');
  } else {
    warn('Could not auto-uncomment r2_buckets in wrangler.jsonc — please uncomment it manually.');
  }
}

async function deployWorker() {
  heading('Deploy', 'Build & Deploy to Cloudflare Workers');
  info('Running `npm run deploy`...');
  const res = run(NPM, ['run', 'deploy'], { capture: true });
  const combined = `${res.stdout || ''}\n${res.stderr || ''}`;
  console.log(combined);
  if (res.status !== 0) {
    throw new Error('Deployment failed.');
  }
  const urlMatch = combined.match(/https:\/\/[a-z0-9.-]+\.workers\.dev/i);
  return urlMatch ? urlMatch[0] : null;
}

async function setupSecrets(workerUrl) {
  heading('Secrets', 'Connect Your Slack App & Password');
  while (!workerUrl) {
    const value = (await rl.question('  Worker HTTPS URL or custom domain (Enter to skip manifest): ')).trim();
    if (!value) break;
    const url = URL.parse(value.includes('://') ? value : 'https://' + value);
    if (url?.protocol === 'https:' && url.hostname.includes('.') && !url.username && !url.password) {
      workerUrl = url.origin;
    } else {
      warn('Enter a valid HTTPS URL.');
    }
  }
  info('If you have not created your Slack app yet:');
  info('  1. Open https://api.slack.com/apps -> Create New App -> From a manifest');
  if (workerUrl) {
    const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'slack-app-manifest.json'), 'utf8'));
    manifest.settings.event_subscriptions.request_url = new URL('/api/slack/events', workerUrl).href;
    info('  2. Paste this JSON into Slack:');
    console.log(JSON.stringify(manifest, null, 2));
  } else {
    info('  2. Set request_url in slack-app-manifest.json before pasting it.');
  }
  info('  3. Click Install to Workspace, then copy:');
  info('     - Bot User OAuth Token (xoxb-...) from OAuth & Permissions');
  info('     - Signing Secret from Basic Information');
  console.log('');

  const configureNow = await askYesNo('Enter and upload secrets to Cloudflare now?', true);
  if (!configureNow) {
    info('Skipping secrets for now. Run `npm run setup:secrets` once you have them.');
    return;
  }

  const botToken = (await rl.question('  SLACK_BOT_TOKEN (xoxb-..., Enter to skip): ')).trim();
  if (botToken) putSecret('SLACK_BOT_TOKEN', botToken);

  const signingSecret = (await rl.question('  SLACK_SIGNING_SECRET (Enter to skip): ')).trim();
  if (signingSecret) putSecret('SLACK_SIGNING_SECRET', signingSecret);

  const appPassword = (
    await rl.question('  APP_PASSWORD to lock the web UI (recommended, Enter to skip): ')
  ).trim();
  if (appPassword) {
    putSecret('APP_PASSWORD', appPassword);
    const sessionSecret = crypto.randomBytes(32).toString('hex');
    putSecret('SESSION_SECRET', sessionSecret);
  }
}

async function setupCustomDomain() {
  heading('Optional Domain', 'Use Your Own Custom Domain');
  info('If you already own a domain, you can serve Slack Freeium at e.g. slack.yourdomain.com.');
  info('Requirement: the domain must be added as a free site (DNS zone) in Cloudflare.');
  console.log('');

  const wantDomain = await askYesNo('Configure a custom domain in wrangler.jsonc now?', false);
  if (!wantDomain) {
    info('No problem — your *.workers.dev URL works out of the box!');
    info('Open Settings in the sidebar or run npm run setup:domain to add one later.');
    return;
  }

  const domain = (await rl.question('  Enter hostname (e.g. slack.yourdomain.com): '))
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/\/.*$/, '');

  if (!domain) {
    info('No domain entered — skipping.');
    return;
  }

  let content = readWrangler();
  if (content.includes('"routes"')) {
    warn('wrangler.jsonc already contains a "routes" block — please update it manually.');
    info(`  Target custom domain: ${domain}`);
    return;
  }

  const keepWorkerUrl = /^\s*"workers_dev"\s*:/m.test(content) ? '' : '  "workers_dev": true,\n';
  const insertion = `${keepWorkerUrl}  "routes": [
    {
      "pattern": "${domain}",
      "custom_domain": true
    }
  ],
  "triggers": {`;

  if (content.includes('  "triggers": {')) {
    content = content.replace('  "triggers": {', insertion);
    writeWrangler(content);
    ok(`Added custom domain route for ${domain} in wrangler.jsonc.`);
    if (await askYesNo('Redeploy now to activate the custom domain?', true)) {
      await deployWorker();
      ok(`Live at https://${domain} (DNS & SSL usually activate within 1–2 minutes).`);
      warn(`Remember to update your Slack Event Subscriptions Request URL to https://${domain}/api/slack/events`);
    }
  } else {
    warn('Could not find insertion point in wrangler.jsonc. Add routes manually (see README.md).');
  }
}

async function main() {
  console.log('\x1b[1mSlack Freeium — Guided Cloudflare Setup\x1b[0m');
  try {
    await ensureCloudflareLogin();

    if (mode === 'r2') {
      await setupR2Bucket();
      if (await askYesNo('Redeploy Worker with R2 enabled?', true)) {
        await deployWorker();
      }
      return;
    }

    if (mode === 'secrets') {
      await setupSecrets(null);
      return;
    }

    if (mode === 'domain') {
      await setupCustomDomain();
      return;
    }

    // Full setup flow
    await ensureD1Database();
    await setupR2Bucket();
    const workerUrl = await deployWorker();
    await setupSecrets(workerUrl);
    await setupCustomDomain();

    console.log('\n\x1b[1;32mAll set!\x1b[0m Final two quick steps:');
    console.log('  1. Use /invite @Slack Freeium per channel or npm run join:all for all public channels.');
    console.log(`  2. Open ${workerUrl || 'your Worker URL'} -> Storage & Sync -> Sync Last 90 Days.`);
  } finally {
    rl.close();
  }
}

main().catch((err) => {
  console.error(`\n\x1b[31mSetup stopped:\x1b[0m ${err.message}`);
  process.exitCode = 1;
});
