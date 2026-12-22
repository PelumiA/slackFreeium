import { setTimeout as sleep } from 'node:timers/promises';

const token = process.env.SLACK_BOT_TOKEN?.trim();

async function slack(method, params) {
  for (let attempt = 0; ; attempt++) {
    const response = await fetch('https://slack.com/api/' + method, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token },
      body: new URLSearchParams(params),
    });
    if (response.status === 429 && attempt < 3) {
      await sleep(1000 * (Number(response.headers.get('retry-after')) || 60));
      continue;
    }
    if (!response.ok) throw new Error('Slack HTTP ' + response.status);
    const result = await response.json();
    if (!result.ok && result.error !== 'already_in_channel') {
      throw new Error(result.error === 'missing_scope'
        ? 'Add channels:read and channels:join to bot scopes and reinstall the Slack app.'
        : result.error);
    }
    return result;
  }
}

async function main() {
  if (!token?.startsWith('xoxb-')) throw new Error('Set SLACK_BOT_TOKEN to your Slack bot token first.');
  let cursor = '';
  let joined = 0;
  let failed = 0;
  do {
    const page = await slack('conversations.list', {
      types: 'public_channel', exclude_archived: 'true', limit: '200', cursor,
    });
    for (const channel of page.channels) {
      if (channel.is_member || channel.is_private || channel.is_archived) continue;
      try {
        await slack('conversations.join', { channel: channel.id });
        console.log('Joined #' + channel.name);
        joined++;
      } catch (error) {
        console.error('#' + channel.name, error.message);
        failed++;
      }
    }
    cursor = page.response_metadata?.next_cursor;
  } while (cursor);
  console.log('Joined ' + joined + ' public channels. Failed: ' + failed);
  if (failed) process.exitCode = 1;
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
