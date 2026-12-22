import { useState, useEffect, useRef } from 'react';
import { api } from './lib/api';
import { notify, read, save } from './lib/ui';
import type { Channel, Message } from './types';

interface View {
  id: string;
  target?: number;
  offset?: number;
  reply?: string;
}
function linked(): View {
  const p = new URLSearchParams(location.hash.slice(1));
  const ts = p.get('ts') || '';
  return {
    id: p.get('channel') || '',
    target: Number(p.get('parent') || ts) || undefined,
    reply: ts || undefined,
  };
}
export function useStream(channels: Channel[], authenticated: boolean) {
  const [view, setView] = useState<View>({ id: '' });
  const [messages, setMessages] = useState<Message[]>([]);
  const [thread, setThread] = useState<Message | null>(null);
  const [loading, setLoading] = useState(false);
  const [paging, setPaging] = useState(false);
  const [older, setOlder] = useState(false);
  const [newer, setNewer] = useState(false);
  const [error, setError] = useState('');
  const generation = useRef(0);
  function navigate(next: View) {
    generation.current++;
    setThread(null);
    setLoading(true);
    setMessages([]);
    setError('');
    setPaging(false);
    setView({ ...next });
    save('channel', next.id);
    if (location.hash) history.replaceState(null, '', location.pathname + location.search);
  }
  function select(id: string) {
    navigate({ id, ...read('position-' + id, {}) });
  }
  useEffect(() => {
    if (!authenticated || !channels.length) {
      setView({ id: '' });
      setThread(null);
      setMessages([]);
      return;
    }
    const has = (id: string) => channels.some((c) => c.id === id);
    function openLink() {
      const link = linked();
      if (has(link.id)) navigate(link);
      else if (link.id) notify('This channel is unavailable.');
    }
    window.addEventListener('hashchange', openLink);
    if (!has(view.id)) {
      const saved = read('channel', '');
      if (has(linked().id)) openLink();
      else {
        if (linked().id) notify('This channel is unavailable.');
        select(has(saved) ? saved : channels[0].id);
      }
    }
    return () => window.removeEventListener('hashchange', openLink);
  }, [channels, authenticated, view.id]);
  useEffect(() => {
    if (!view.id || !authenticated) return;
    const version = ++generation.current;
    api
      .getMessages(view.id, null, 50, view.target)
      .then((res) => {
        if (version !== generation.current) return;
        setMessages(res.messages);
        setOlder(res.hasMore);
        setNewer(!!res.newer);
        const parent = res.messages.find((m) => m.tsNum === view.target);
        if (view.reply && !parent) notify('Message unavailable. Showing nearby history.');
        if (parent && view.reply && (view.reply !== parent.ts || parent.replyCount))
          setThread(parent);
        if (
          view.target &&
          !view.reply &&
          view.offset === undefined &&
          !res.messages.some((m) => m.tsNum >= view.target!)
        )
          notify('No messages after that date. Showing the latest available.');
      })
      .catch(() => {
        if (version === generation.current) setError('Could not load this channel.');
      })
      .finally(() => {
        if (version === generation.current) setLoading(false);
      });
    return () => {
      generation.current++;
    };
  }, [view, authenticated]);
  async function page(forward = false) {
    if (paging || !messages.length) return;
    const version = generation.current;
    setPaging(true);
    try {
      const r = await api.getMessages(
        view.id,
        forward ? null : messages[0].tsNum,
        50,
        undefined,
        forward ? messages[messages.length - 1].tsNum : undefined,
      );
      if (version !== generation.current) return;
      setMessages(forward ? [...messages, ...r.messages] : [...r.messages, ...messages]);
      if (forward) setNewer(!!r.newer);
      else setOlder(r.hasMore);
    } catch {
      notify('Could not load more messages. Try again.');
    } finally {
      if (version === generation.current) setPaging(false);
    }
  }
  return {
    view,
    navigate,
    select,
    messages,
    thread,
    setThread,
    loading,
    paging,
    older,
    newer,
    error,
    page,
  };
}
