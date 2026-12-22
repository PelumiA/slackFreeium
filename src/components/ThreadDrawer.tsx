import { Skeleton, notify } from '../lib/ui';
import { X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import type { Channel, Message, User } from '../types';
import { MessageItem } from './MessageItem';

interface ThreadDrawerProps {
  target?: string;
  channel: Channel;
  parentMessage: Message;
  usersById: Map<string, User>;
  channelsById: Map<string, Channel>;
  onSelectChannel: (channelId: string) => void;
  onClose: () => void;
}

export function ThreadDrawer({
  target,
  channel,
  parentMessage,
  usersById,
  channelsById,
  onSelectChannel,
  onClose,
}: ThreadDrawerProps) {
  const [parent, setParent] = useState<Message>(parentMessage);
  const [replies, setReplies] = useState<Message[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!target || loading) return;
    const item = Array.from(document.querySelectorAll<HTMLElement>('aside [data-ts]')).find(
      (n) => n.dataset.ts === target,
    );
    if (item) {
      item.scrollIntoView({ block: 'center' });
      item.classList.add('found');
    } else notify('Reply unavailable in this archive.');
    return () => item?.classList.remove('found');
  }, [target, loading]);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setParent(parentMessage);
    api
      .getThread(channel.id, parentMessage.ts)
      .then((res) => {
        if (!active) return;
        if (res.parent) setParent(res.parent);
        setReplies(res.replies);
      })
      .catch((err) => {
        if (active) notify(err.message || 'Failed to load thread');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [channel.id, parentMessage]);

  return (
    <aside className="flex h-full w-full max-w-[400px] shrink-0 flex-col border-l border-slate-200 bg-white dark:border-zinc-800 dark:bg-[#1A1D21]">
      <div className="flex h-14 shrink-0 items-center justify-between border-b border-slate-200 px-4 dark:border-zinc-800">
        <div className="min-w-0">
          <h3 className="text-[15px] font-bold text-slate-900 dark:text-white">Thread</h3>
          <p className="truncate text-[12px] text-slate-500 dark:text-zinc-400">#{channel.name}</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="cursor-pointer rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white"
          aria-label="Close thread"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="scroll-subtle flex-1 overflow-y-auto py-3">
        <MessageItem
          message={parent}
          usersById={usersById}
          channelsById={channelsById}
          grouped={false}
          inThread
          onSelectChannel={onSelectChannel}
        />

        <div className="my-3 flex items-center gap-3 px-4">
          <span className="text-[12px] font-medium text-slate-500 dark:text-zinc-400">
            {loading
              ? 'Loading replies...'
              : `${replies.length} ${replies.length === 1 ? 'reply' : 'replies'}`}
          </span>
          <div className="h-px flex-1 bg-slate-200 dark:bg-zinc-800" />
        </div>

        {loading ? (
          <div className="flex justify-center py-6">
            <Skeleton rows={2} />
          </div>
        ) : (
          <div className="space-y-1">
            {replies.map((reply) => (
              <MessageItem
                key={reply.ts}
                message={reply}
                usersById={usersById}
                channelsById={channelsById}
                grouped={false}
                inThread
                onSelectChannel={onSelectChannel}
              />
            ))}
          </div>
        )}
      </div>
    </aside>
  );
}
