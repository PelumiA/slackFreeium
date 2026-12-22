import { ChevronUp, Hash, Loader2, Lock } from 'lucide-react';
import { formatDayLabel } from '../lib/mrkdwn';
import type { Channel, Message, User } from '../types';
import { MessageItem } from './MessageItem';

interface MessageListProps {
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
  if (loading) {
    return (
      <div className="flex flex-1 items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-slate-400" />
      </div>
    );
  }

  let lastDay = '';
  let lastUser: string | null = null;
  let lastTs = 0;

  return (
    <div className="scroll-subtle flex-1 overflow-y-auto pb-8">
      {/* Top pagination button or channel origin banner */}
      {hasMore ? (
        <div className="flex justify-center pt-5 pb-2">
          <button
            type="button"
            onClick={onLoadOlder}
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
              <div key={msg.ts}>
                {showDayDivider && (
                  <div className="relative my-4 flex items-center justify-center">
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
    </div>
  );
}
