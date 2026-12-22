import { handleApiRequest } from './api';
import { processSlackEvent, syncWorkspaceFromSlack, verifySlackSignature } from './slack';
import type { Env, SlackEventPayload } from './types';

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);

    // Slack Events API webhook (signature-verified, bypasses user login cookie)
    if (url.pathname === '/api/slack/events' && request.method === 'POST') {
      const rawBody = await request.text();
      if (!env.SLACK_SIGNING_SECRET) {
        // Slack verifies the URL during app creation, before a secret is available.
        const probe = await new Response(rawBody).json<SlackEventPayload>().catch(() => null);
        if (probe?.type === 'url_verification' && typeof probe.challenge === 'string') {
          return Response.json({ challenge: probe.challenge });
        }
        return new Response('SLACK_SIGNING_SECRET is not configured', { status: 500 });
      }

      const valid = await verifySlackSignature(request, rawBody, env.SLACK_SIGNING_SECRET);
      if (!valid) {
        return new Response('Invalid Slack signature', { status: 401 });
      }

      let payload: SlackEventPayload;
      try {
        payload = JSON.parse(rawBody) as SlackEventPayload;
      } catch {
        return new Response('Invalid JSON', { status: 400 });
      }

      // Initial Events API endpoint verification
      if (payload.type === 'url_verification' && payload.challenge) {
        return new Response(JSON.stringify({ challenge: payload.challenge }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      // Ignore Slack retries if we already acknowledged slowly; DB upserts are idempotent anyway
      if (payload.type === 'event_callback') {
        ctx.waitUntil(
          processSlackEvent(env, payload).catch((err) => {
            console.error('Error processing Slack event:', err);
          })
        );
      }

      return new Response('ok', { status: 200 });
    }

    if (url.pathname.startsWith('/api/')) {
      return handleApiRequest(request, env);
    }

    return env.ASSETS.fetch(request);
  },

  async scheduled(_controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    if (!env.SLACK_BOT_TOKEN) return;
    // Daily safety-net sync looks back 3 days to catch anything missed during webhook downtime
    ctx.waitUntil(
      syncWorkspaceFromSlack(env, { lookbackDays: 3 }).catch((err) => {
        console.error('Scheduled Slack sync failed:', err);
      })
    );
  },
};
