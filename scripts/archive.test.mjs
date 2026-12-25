import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import assert from 'node:assert/strict';

registerHooks({
  resolve(specifier, context, next) {
    if (
      context.parentURL?.endsWith('.ts') &&
      specifier.startsWith('./') &&
      !specifier.endsWith('.ts')
    )
      specifier += '.ts';
    return next(specifier, context);
  },
});
const { handleApiRequest } = await import('../worker/api.ts');
const { processSlackEvent, syncWorkspaceFromSlack } = await import('../worker/slack.ts');

const db = new DatabaseSync(':memory:');
for (const file of ['migrations/0001_init.sql', 'scripts/seed-demo.sql'])
  db.exec(readFileSync(file, 'utf8'));
const DB = {
  prepare(sql) {
    const stmt = db.prepare(sql);
    let params = [];
    return {
      bind(...args) {
        params = args;
        return this;
      },
      async all() {
        return { results: stmt.all(...params), meta: { size_after: 1234 } };
      },
      async first(key) {
        const row = stmt.get(...params);
        return key ? row?.[key] : row;
      },
      async run() {
        return stmt.run(...params);
      },
    };
  },
};
const origin = 'https://example.test';
const get = async (path) =>
  (await handleApiRequest(new Request(origin + '/api/' + path), { DB })).json();
const manage = (action, body, env = {}, source = origin) =>
  handleApiRequest(
    new Request(origin + '/api/manage/' + action, {
      method: 'POST',
      headers: { origin: source, Authorization: 'Bearer test-password' },
      body: JSON.stringify(body),
    }),
    { DB, ...env },
  );

test('filters combine with full text and work without keywords', async () => {
  const { results } = await get(
    'search?q=outage&channel=C01GENERAL&sender=U01ALICE&from=1766246400&until=1766247000',
  );
  assert.equal(results.length, 1);
  assert.equal(results[0].threadTs, '1766246400.000100');
  assert.equal((await get('search?sender=U01ALICE&until=100')).results.length, 0);
  assert.ok((await get('search?channel=C01GENERAL')).results.length);
  assert.equal(
    (await get('search?files=1')).results.length,
    db
      .prepare("SELECT COUNT(*) n FROM messages WHERE files_json!='[]' OR attachments_json!='[]'")
      .get().n,
  );
});
test('search keeps punctuated words intact and treats operators as text', async () => {
  const text = 'Notes from the follow-up at 10:30, see v1.2 (draft) OR ask "Sam"';
  db.prepare(
    "INSERT INTO messages(channel_id,ts,ts_num,text,updated_at) VALUES('C01GENERAL','50',50,?,1)",
  ).run(text);
  db.prepare("INSERT INTO messages_fts(channel_id,ts,text) VALUES('C01GENERAL','50',?)").run(text);
  const count = async (q) =>
    (await get('search?until=100&q=' + encodeURIComponent(q))).results.length;
  for (const q of ['follow-up', 'follow-u', '10:30', '(draft)', '"Sam"', 'notes - draft', 'OR'])
    assert.equal(await count(q), 1, q);
  assert.equal(await count('up-follow'), 0);
  assert.equal(await count('- "*'), 0);
});
test('date window includes the target and pages forward without overlap', async () => {
  db.exec("INSERT INTO channels(id,name,updated_at) VALUES('C9','history',1)");
  const insert = db.prepare(
    "INSERT INTO messages(channel_id,ts,ts_num,text,updated_at) VALUES('C9',?,?, 'test',1)",
  );
  for (let i = 1; i <= 150; i++) insert.run(String(i), i);
  const path = 'channels/C9/messages?';
  const r = await get(path + 'around=65');
  assert.ok(r.newer && r.hasMore);
  assert.equal(r.messages[25].ts, '65');
  assert.equal((await get(path + 'after=89')).messages[0].ts, '90');
  assert.equal((await get(path + 'before=40')).messages.at(-1).ts, '39');
});
test('management needs a protected session and same origin, paused messages are skipped', async () => {
  const env = { APP_PASSWORD: 'test-password', SLACK_BOT_TOKEN: 'fake' };
  const body = { id: 'C9', paused: true };
  assert.equal((await manage('pause', body)).status, 403);
  assert.equal((await manage('pause', body, env, 'https://other.test')).status, 403);
  assert.equal((await manage('pause', body, env)).status, 200);
  assert.deepEqual((await get('status')).paused, ['C9']);
  await processSlackEvent(
    { DB },
    { event: { type: 'message', channel: 'C9', ts: '999', text: 'skip' } },
  );
  assert.equal(db.prepare("SELECT count(*) n FROM messages WHERE ts='999'").get().n, 0);
  const previous = global.fetch;
  try {
    global.fetch = async (url, init) => {
      const method = new URL(url).pathname.split('/').pop();
      if (method === 'conversations.join') {
        assert.equal(init.method, 'POST');
        assert.equal(init.body.get('channel'), 'C9');
        return Response.json({ ok: true });
      }
      if (method === 'conversations.list')
        return Response.json({
          ok: true,
          channels: [{ id: 'C9', name: 'history', is_member: true }],
        });
      if (method === 'users.list') return Response.json({ ok: true, members: [] });
      throw Error('Unexpected Slack call ' + method);
    };
    assert.equal(
      (await manage('join', { id: 'C9' }, { ...env, CHANNEL_ALLOWLIST: 'C1' })).status,
      403,
    );
    assert.equal((await manage('join', { id: 'C9' }, env)).status, 200);
    const summary = await syncWorkspaceFromSlack({ DB, ...env }, { lookbackDays: 3 });
    assert.equal(summary.channelsSynced, 0);
    assert.equal((await get('status')).history[0].days, 3);
  } finally {
    global.fetch = previous;
  }
  assert.equal((await manage('pause', { ...body, paused: false }, env)).status, 200);
  assert.deepEqual((await get('status')).paused, []);
});
