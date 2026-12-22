import { Fragment, type ReactNode } from 'react';
import { decodeHtmlEntities, resolveEmoji } from '../lib/mrkdwn';
import type { Channel, User } from '../types';

interface MrkdwnTextProps {
  text: string;
  usersById: Map<string, User>;
  channelsById: Map<string, Channel>;
  onSelectChannel?: (channelId: string) => void;
}

function renderInline(
  input: string,
  usersById: Map<string, User>,
  channelsById: Map<string, Channel>,
  onSelectChannel?: (channelId: string) => void,
  keyPrefix = 'in'
): ReactNode[] {
  // Match inline code, Slack links/mentions, emoji shortcodes, bold, italic, strike
  const pattern =
    /(`[^`\n]+`)|(<([@#])([A-Z0-9]+)(?:\|([^>]+))?>)|(<(https?:\/\/[^>|]+)(?:\|([^>]+))?>)|(:[a-z0-9_+\-]+:)|(\*[^*\n]+\*)|(_[^_\n]+_)|(~[^~\n]+~)/gi;

  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = pattern.exec(input)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(decodeHtmlEntities(input.slice(lastIndex, match.index)));
    }

    const key = `${keyPrefix}-${idx++}`;

    if (match[1]) {
      // Inline code
      nodes.push(
        <code
          key={key}
          className="font-mono-code rounded border border-slate-200 bg-slate-100 px-1 py-0.5 text-[12.5px] text-rose-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-rose-300"
        >
          {decodeHtmlEntities(match[1].slice(1, -1))}
        </code>
      );
    } else if (match[2]) {
      // Mention or Channel reference
      const prefix = match[3];
      const id = match[4];
      const fallbackLabel = match[5];
      if (prefix === '@') {
        const user = usersById.get(id);
        const label = user ? user.displayName : fallbackLabel || id;
        nodes.push(
          <span
            key={key}
            className="rounded bg-sky-100/90 px-1 py-0.5 font-medium text-sky-800 dark:bg-sky-900/50 dark:text-sky-300"
          >
            @{label}
          </span>
        );
      } else {
        const ch = channelsById.get(id);
        const label = ch ? ch.name : fallbackLabel || id;
        nodes.push(
          <button
            key={key}
            type="button"
            onClick={() => onSelectChannel?.(id)}
            className="cursor-pointer rounded bg-sky-100/90 px-1 py-0.5 font-medium text-sky-800 hover:bg-sky-200/80 dark:bg-sky-900/50 dark:text-sky-300 dark:hover:bg-sky-900/80"
          >
            #{label}
          </button>
        );
      }
    } else if (match[6]) {
      // URL link
      const href = decodeHtmlEntities(match[7]);
      const label = match[8] ? decodeHtmlEntities(match[8]) : href;
      const safe = /^https?:\/\//i.test(href);
      if (safe) {
        nodes.push(
          <a
            key={key}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="break-all text-[#1264A3] underline decoration-[#1264A3]/40 underline-offset-2 hover:decoration-[#1264A3] dark:text-sky-400 dark:decoration-sky-400/40"
          >
            {label}
          </a>
        );
      } else {
        nodes.push(label);
      }
    } else if (match[9]) {
      // Emoji shortcode
      const emojiName = match[9].slice(1, -1);
      const resolved = resolveEmoji(emojiName);
      nodes.push(
        <span key={key} title={`:${emojiName}:`} className={resolved.startsWith(':') ? 'text-slate-500 dark:text-zinc-400' : 'text-[1.08em] leading-none'}>
          {resolved}
        </span>
      );
    } else if (match[10]) {
      nodes.push(
        <strong key={key} className="font-semibold">
          {renderInline(match[10].slice(1, -1), usersById, channelsById, onSelectChannel, key)}
        </strong>
      );
    } else if (match[11]) {
      nodes.push(
        <em key={key} className="italic">
          {renderInline(match[11].slice(1, -1), usersById, channelsById, onSelectChannel, key)}
        </em>
      );
    } else if (match[12]) {
      nodes.push(
        <s key={key} className="line-through opacity-75">
          {renderInline(match[12].slice(1, -1), usersById, channelsById, onSelectChannel, key)}
        </s>
      );
    }

    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < input.length) {
    nodes.push(decodeHtmlEntities(input.slice(lastIndex)));
  }

  return nodes;
}

export function MrkdwnText({
  text,
  usersById,
  channelsById,
  onSelectChannel,
}: MrkdwnTextProps) {
  if (!text) return null;

  // Split out triple-backtick code blocks first
  const parts = text.split(/(```[\s\S]*?```)/g);

  return (
    <div className="space-y-1 text-[14.5px] leading-[1.48] text-slate-900 break-words dark:text-zinc-100">
      {parts.map((part, i) => {
        if (part.startsWith('```') && part.endsWith('```') && part.length >= 6) {
          const inner = part.slice(3, -3).replace(/^[a-zA-Z0-9_-]+\n/, '').replace(/^\n/, '');
          return (
            <pre
              key={`cb-${i}`}
              className="font-mono-code my-1.5 overflow-x-auto rounded-lg border border-slate-200 bg-slate-50 p-3 text-[12.5px] leading-relaxed text-slate-800 dark:border-zinc-700/80 dark:bg-zinc-900/90 dark:text-zinc-200"
            >
              <code>{decodeHtmlEntities(inner)}</code>
            </pre>
          );
        }

        const lines = part.split('\n');
        return (
          <Fragment key={`txt-${i}`}>
            {lines.map((line, li) => {
              const trimmedQuote = line.replace(/^&gt;\s?/, '');
              const isQuote = line.startsWith('&gt;') || line.startsWith('>');
              const cleanLine = line.startsWith('&gt;') ? trimmedQuote : line.replace(/^>\s?/, '');

              if (isQuote) {
                return (
                  <blockquote
                    key={`ln-${i}-${li}`}
                    className="border-l-4 border-slate-300 pl-3 text-slate-700 dark:border-zinc-600 dark:text-zinc-300"
                  >
                    {renderInline(cleanLine, usersById, channelsById, onSelectChannel, `q-${i}-${li}`)}
                  </blockquote>
                );
              }

              if (line.trim() === '' && (li === 0 || li === lines.length - 1)) {
                return null;
              }

              return (
                <div key={`ln-${i}-${li}`} className="min-h-[1.2em]">
                  {renderInline(line, usersById, channelsById, onSelectChannel, `l-${i}-${li}`)}
                </div>
              );
            })}
          </Fragment>
        );
      })}
    </div>
  );
}
