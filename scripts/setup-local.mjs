import { createServer } from 'node:http';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const host = '127.0.0.1:47831';
const tasks = new Map([
  ['/domain', 'domain'],
  ['/r2', 'r2'],
  ['/secrets', 'secrets'],
]);
let selected;
const server = createServer((req, res) => {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'none'; frame-ancestors 'none'; form-action 'self'; style-src 'unsafe-inline'",
  );
  const task = tasks.get(req.url);
  if (selected || !task || req.headers.host !== host) {
    res.writeHead(404).end('Unavailable');
    return;
  }
  const page =
    '<meta name="viewport" content="width=device-width"><title>Slack Freeium setup</title><body style="max-width:32rem;margin:12vh auto;padding:1rem;font:16px system-ui;color:#251831"><h2>Slack Freeium</h2>';
  if (req.method === 'GET') {
    res.end(
      page +
        '<p>Start <strong>npm run setup:' +
        task +
        '</strong> in your local project? Continue in the terminal to review and apply changes.</p><form method="post"><button style="font:inherit;background:#1264a3;color:white;border:none;border-radius:6px;padding:10px 16px;cursor:pointer">Start setup</button></form>',
    );
    return;
  }
  if (req.method !== 'POST' || req.headers.origin !== 'http://' + host) {
    res.writeHead(403).end('Open the local confirmation page first.');
    return;
  }
  selected = task;
  clearTimeout(timeout);
  res.setHeader('Connection', 'close');
  res.end(page + '<p>Return to your terminal to complete setup. You can close this tab.</p>');
  server.close(() => {
    const result = spawnSync(
      process.execPath,
      [fileURLToPath(new URL('./setup.mjs', import.meta.url)), '--' + selected + '-only'],
      { stdio: 'inherit' },
    );
    process.exitCode = result.status ?? 1;
  });
});
const timeout = setTimeout(() => server.close(), 600000).unref();
server.listen(47831, '127.0.0.1', () =>
  console.log(
    'Choose Run locally in Slack Freeium Settings within 10 minutes. Press Ctrl+C to cancel.',
  ),
);
