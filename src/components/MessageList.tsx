import { useLayoutEffect, useRef, useState } from 'react';
import { Skeleton, save } from '../lib/ui';
import { ArrowDown, ChevronUp, Hash, Loader2, Lock } from 'lucide-react';
import { formatDayLabel } from '../lib/mrkdwn';
import type { Channel, Message, User } from '../types';
import { MessageItem } from './MessageItem';

interface MessageListProps {
  target?: number;
  offset?: number;
  newer: boolean;
  onNewer: () => void;
  latest: () => void;
  channel: Channel;
  messages: Message[];
  usersById: Map<string, User>;
  channelsById: Map<string, Channel>;
  loading: boolean;
  loadingOlder: boolean;
  hasMore: boolean;
  onLoadOlder: () => void;
  onSelectChannel: (channelId: string) => void;
  onOpenThread: (message: Message) => void;
}

export function MessageList({
  target,
  offset,
  newer,
  onNewer,
  latest,
  channel,
  messages,
  usersById,
  channelsById,
  loading,
  loadingOlder,
  hasMore,
  onLoadOlder,
  onSelectChannel,
  onOpenThread,
}: MessageListProps) {
  const scroll = useRef<HTMLDivElement>(null);
  const [away, setAway] = useState(false);
  const previous = useRef<{ top: number; height: number; first: string } | null>(null);
  useLayoutEffect(() => {
    const el = scroll.current;
    if (!el || loading) return;
    const items = [...el.querySelectorAll<HTMLElement>('[data-ts]')];
    const found = items.find((n) => Number(n.dataset.ts) >= Number(target));
    if (target && items.length) {
      const node = found || items[items.length - 1];
      el.scrollTop +=
        node.getBoundingClientRect().top -
        el.getBoundingClientRect().top -
        (offset ?? el.clientHeight / 3);
      if (offset === undefined) node.classList.add('found');
    } else el.scrollTop = el.scrollHeight;
    setAway(el.scrollHeight - el.scrollTop - el.clientHeight > 140);
  }, [channel.id, target, loading, offset]);
  useLayoutEffect(() => {
    const el = scroll.current,
      p = previous.current;
    if (el && p && p.first !== messages[0]?.ts) el.scrollTop = p.top + el.scrollHeight - p.height;
    previous.current = null;
  }, [messages]);
  if (loading) return <Skeleton />;
  const remember = () => {
    const el = scroll.current!;
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    setAway(distance > 140);
    const top = el.getBoundingClientRect().top;
    const rows = el.querySelectorAll<HTMLElement>('[data-ts]');
    let low = 0,
      high = rows.length;
    while (low < high) {
      const mid = Math.floor((low + high) / 2);
      if (rows[mid].getBoundingClientRect().bottom <= top + 32) low = mid + 1;
      else high = mid;
    }
    const node = rows[low];
    if (node)
      save(
        'position-' + channel.id,
        !newer && distance < 10
          ? null
          : { target: Number(node.dataset.ts), offset: node.getBoundingClientRect().top - top },
      );
  };
  let lastDay = '';
  let lastUser: string | null = null;
  let lastTs = 0;

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div
        ref={scroll}
        onScroll={remember}
        className="scroll-subtle flex-1 overflow-y-auto pb-8 [overflow-anchor:none]"
      >
        {/* Top pagination button or channel origin banner */}
        {hasMore ? (
          <div className="flex justify-center pt-5 pb-2">
            <button
              type="button"
              onClick={() => {
                const el = scroll.current!;
                previous.current = {
                  top: el.scrollTop,
                  height: el.scrollHeight,
                  first: messages[0]?.ts,
                };
                onLoadOlder();
              }}
              disabled={loadingOlder}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-slate-200 bg-white px-4 py-1.5 text-[12.5px] font-medium text-slate-700 shadow-xs transition-colors hover:bg-slate-50 disabled:opacity-60 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
            >
              {loadingOlder ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <ChevronUp className="h-3.5 w-3.5" />
              )}
              Load older messages
            </button>
          </div>
        ) : (
          <div className="px-5 pt-8 pb-4">
            <div className="mb-2 flex h-11 w-11 items-center justify-center rounded-xl bg-slate-100 text-slate-700 dark:bg-zinc-800 dark:text-zinc-200">
              {channel.isPrivate ? <Lock className="h-5 w-5" /> : <Hash className="h-5 w-5" />}
            </div>
            <h2 className="text-[20px] font-bold tracking-tight text-slate-900 dark:text-white">
              {channel.isPrivate ? channel.name : `#${channel.name}`}
            </h2>
            <p className="mt-1 max-w-xl text-[13.5px] text-slate-500 dark:text-zinc-400">
              {channel.purpose ||
                channel.topic ||
                `Start of your archived history for #${channel.name}.`}
            </p>
          </div>
        )}

        {messages.length === 0 ? (
          <div className="px-5 py-10 text-center text-[13.5px] text-slate-500 dark:text-zinc-400">
            No archived messages in this channel yet.
          </div>
        ) : (
          <div>
            {messages.map((msg) => {
              const day = formatDayLabel(msg.tsNum);
              const showDayDivider = day !== lastDay;
              const grouped =
                !showDayDivider &&
                !msg.isDeleted &&
                lastUser === (msg.userId || msg.username) &&
                msg.tsNum - lastTs < 300;

              lastDay = day;
              lastUser = msg.userId || msg.username;
              lastTs = msg.tsNum;

              return (
                <div className="contents" key={msg.ts}>
                  {showDayDivider && (
                    <div className="sticky top-1 z-10 my-4 flex pointer-events-none items-center justify-center">
                      <div className="absolute inset-x-0 border-t border-slate-200 dark:border-zinc-800" />
                      <span className="relative rounded-full border border-slate-200 bg-white px-3.5 py-0.5 text-[12px] font-semibold text-slate-700 shadow-2xs dark:border-zinc-700 dark:bg-[#1A1D21] dark:text-zinc-200">
                        {day}
                      </span>
                    </div>
                  )}
                  <MessageItem
                    message={msg}
                    usersById={usersById}
                    channelsById={channelsById}
                    grouped={grouped}
                    onSelectChannel={onSelectChannel}
                    onOpenThread={onOpenThread}
                  />
                </div>
              );
            })}
          </div>
        )}
        {newer && (
          <button disabled={loadingOlder} onClick={onNewer} className="action mx-auto my-5 block">
            Load newer messages
          </button>
        )}
      </div>
      {(away || newer) && (
        <button
          className="absolute bottom-4 right-5 z-20 flex items-center gap-2 rounded-full bg-[#1264a3] px-4 py-2 text-sm font-semibold text-white shadow-lg"
          onClick={() => {
            if (newer || target) latest();
            else scroll.current!.scrollTop = scroll.current!.scrollHeight;
          }}
        >
          <ArrowDown size={15} />
          Back to latest
        </button>
      )}
    </div>
  );
}
