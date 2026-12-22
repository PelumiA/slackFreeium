import { useContext, useState } from 'react';
import { TimeFormat, copy } from '../lib/ui';
import { Ellipsis, Copy, Link2, FileText, MessageSquareText, Trash2 } from 'lucide-react';
import { formatBytes, formatRelativeTime, formatTime, resolveEmoji } from '../lib/mrkdwn';
import type { Channel, Message, User } from '../types';
import { MrkdwnText } from './MrkdwnText';

interface MessageItemProps {
  message: Message;
  usersById: Map<string, User>;
  channelsById: Map<string, Channel>;
  grouped: boolean;
  inThread?: boolean;
  onSelectChannel?: (channelId: string) => void;
  onOpenThread?: (message: Message) => void;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return name.slice(0, 2).toUpperCase();
}

export function MessageItem({
  message,
  usersById,
  channelsById,
  grouped,
  inThread = false,
  onSelectChannel,
  onOpenThread,
}: MessageItemProps) {
  const [actions, setActions] = useState(false);
  const hour12 = useContext(TimeFormat);
  const user = message.userId ? usersById.get(message.userId) : undefined;
  const displayName = user?.displayName || message.username || message.userId || 'Unknown';
  const avatarColor = user?.color || '#4A154B';
  const isBot = user?.isBot || message.subtype === 'bot_message';

  const latestReplyUnix = message.latestReply ? Math.floor(Number(message.latestReply)) : null;

  return (
    <div
      data-ts={message.ts}
      className={`message-row group relative flex gap-3 px-4 transition-colors hover:bg-slate-50/90 dark:hover:bg-white/[0.03] sm:px-5 ${
        grouped ? 'py-0.5' : 'pt-2.5 pb-1'
      }`}
    >
      {/* Left gutter: avatar or hover timestamp */}
      <div className="w-9 shrink-0 pt-0.5">
        {grouped ? (
          <span className="hidden select-none text-[10.5px] font-medium text-slate-400 tabular-nums group-hover:block dark:text-zinc-500">
            {formatTime(message.tsNum, hour12).replace(/\s?(AM|PM)/, '')}
          </span>
        ) : user?.avatarUrl ? (
          <img
            src={user.avatarUrl}
            alt={displayName}
            className="h-9 w-9 rounded-lg object-cover ring-1 ring-black/5 dark:ring-white/10"
          />
        ) : (
          <div
            style={{ backgroundColor: avatarColor }}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-[12px] font-bold text-white shadow-xs"
          >
            {getInitials(displayName)}
          </div>
        )}
      </div>

      {/* Main body */}
      <div className="min-w-0 flex-1">
        {!grouped && (
          <div className="mb-0.5 flex flex-wrap items-baseline gap-2">
            <span className="text-[14.5px] font-bold text-slate-900 dark:text-white">
              {displayName}
            </span>
            {isBot && (
              <span className="rounded bg-slate-100 px-1 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:bg-zinc-800 dark:text-zinc-400">
                APP
              </span>
            )}
            <span className="text-[11.5px] text-slate-500 tabular-nums dark:text-zinc-400">
              {formatTime(message.tsNum, hour12)}
            </span>
          </div>
        )}

        {message.isDeleted ? (
          <p className="flex items-center gap-1.5 text-[13.5px] italic text-slate-400 dark:text-zinc-500">
            <Trash2 className="h-3.5 w-3.5" />
            This message was deleted in Slack.
          </p>
        ) : (
          <>
            <MrkdwnText
              text={message.text}
              usersById={usersById}
              channelsById={channelsById}
              onSelectChannel={onSelectChannel}
            />
            {message.editedTs && (
              <span className="ml-0.5 text-[11px] text-slate-400 dark:text-zinc-500">(edited)</span>
            )}
          </>
        )}

        {/* Legacy Slack attachments (link unfurls / bot cards) */}
        {!message.isDeleted && message.attachments.length > 0 && (
          <div className="mt-1.5 space-y-1.5">
            {message.attachments.map((att, idx) => (
              <div
                key={idx}
                className="max-w-xl rounded-r-md border-l-4 bg-slate-50/70 px-3 py-2 text-[13.5px] dark:bg-zinc-800/50"
                style={{
                  borderLeftColor: att.color ? `#${att.color.replace('#', '')}` : '#94a3b8',
                }}
              >
                {att.service_name && (
                  <div className="mb-0.5 text-[11px] font-semibold text-slate-500 dark:text-zinc-400">
                    {att.service_name}
                  </div>
                )}
                {att.title &&
                  (att.title_link ? (
                    <a
                      href={att.title_link}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-semibold text-[#1264A3] hover:underline dark:text-sky-400"
                    >
                      {att.title}
                    </a>
                  ) : (
                    <div className="font-semibold text-slate-900 dark:text-zinc-100">
                      {att.title}
                    </div>
                  ))}
                {(att.text || att.fallback) && (
                  <p className="mt-0.5 text-slate-700 dark:text-zinc-300">
                    {att.text || att.fallback}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Files archived in R2 */}
        {!message.isDeleted && message.files.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-2">
            {message.files.map((file) => {
              const isImage = file.mimetype.startsWith('image/') && Boolean(file.r2_key);
              const fileUrl = `/api/files/${encodeURIComponent(file.id)}`;

              if (isImage) {
                return (
                  <a
                    key={file.id}
                    href={fileUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block overflow-hidden rounded-lg border border-slate-200 bg-slate-50 dark:border-zinc-700 dark:bg-zinc-900"
                  >
                    <img
                      src={fileUrl}
                      alt={file.name}
                      className="max-h-72 max-w-sm object-contain"
                      loading="lazy"
                    />
                  </a>
                );
              }

              return file.r2_key ? (
                <a
                  key={file.id}
                  href={fileUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-[13px] hover:border-slate-300 hover:bg-slate-50 dark:border-zinc-700 dark:bg-zinc-800/80 dark:hover:bg-zinc-800"
                >
                  <FileText className="h-4 w-4 text-sky-600 dark:text-sky-400" />
                  <span className="max-w-[200px] truncate font-medium text-slate-800 dark:text-zinc-100">
                    {file.name}
                  </span>
                  <span className="text-[11px] text-slate-400 tabular-nums">
                    {formatBytes(file.size)}
                  </span>
                </a>
              ) : (
                <div
                  key={file.id}
                  className="inline-flex items-center gap-2 rounded-lg border border-dashed border-slate-200 px-3 py-2 text-[12.5px] text-slate-500 dark:border-zinc-700 dark:text-zinc-400"
                >
                  <FileText className="h-4 w-4" />
                  <span className="max-w-[200px] truncate">{file.name}</span>
                  <span className="text-[11px]">(enable R2 to archive)</span>
                </div>
              );
            })}
          </div>
        )}

        {/* Reactions */}
        {message.reactions.length > 0 && (
          <div className="mt-1.5 flex flex-wrap gap-1">
            {message.reactions.map((rx) => {
              const names = rx.users
                .map((uid) => usersById.get(uid)?.displayName || uid)
                .join(', ');
              return (
                <span
                  key={rx.emoji}
                  title={`:${rx.emoji}: — ${names}`}
                  className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-100/80 px-2 py-0.5 text-[12px] text-slate-700 tabular-nums dark:border-zinc-700 dark:bg-zinc-800/90 dark:text-zinc-200"
                >
                  <span>{resolveEmoji(rx.emoji)}</span>
                  <span className="font-medium">{rx.count}</span>
                </span>
              );
            })}
          </div>
        )}

        {/* Thread reply pill */}
        {!inThread && message.replyCount > 0 && (
          <button
            type="button"
            onClick={() => onOpenThread?.(message)}
            className="mt-1.5 inline-flex cursor-pointer items-center gap-2 rounded-md border border-transparent px-1.5 py-1 text-[12.5px] font-semibold text-[#1264A3] transition-colors hover:border-slate-200 hover:bg-white dark:text-sky-400 dark:hover:border-zinc-700 dark:hover:bg-zinc-800/90"
          >
            <MessageSquareText className="h-3.5 w-3.5" />
            <span>
              {message.replyCount} {message.replyCount === 1 ? 'reply' : 'replies'}
            </span>
            {latestReplyUnix && (
              <span className="font-normal text-slate-500 dark:text-zinc-400">
                Last reply {formatRelativeTime(latestReplyUnix)}
              </span>
            )}
          </button>
        )}
      </div>

      {!message.isDeleted && (
        <div
          className="message-tools"
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget)) setActions(false);
          }}
        >
          <button
            className="message-more"
            aria-expanded={actions}
            aria-label="Message actions"
            onClick={() => setActions(!actions)}
          >
            <Ellipsis size={18} />
          </button>
          <div className="message-actions" data-open={actions} onClick={() => setActions(false)}>
            {message.text && (
              <button title="Copy message" onClick={() => copy(message.text, 'Message')}>
                <Copy size={15} />
              </button>
            )}
            <button
              title="Copy archive link"
              onClick={() =>
                copy(
                  location.origin +
                    location.pathname +
                    '#' +
                    new URLSearchParams({
                      channel: message.channelId,
                      ts: message.ts,
                      parent: message.threadTs || message.ts,
                    }),
                  'Archive link',
                )
              }
            >
              <Link2 size={15} />
            </button>
            {!inThread && (
              <button title="View thread" onClick={() => onOpenThread?.(message)}>
                <MessageSquareText size={15} />
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
