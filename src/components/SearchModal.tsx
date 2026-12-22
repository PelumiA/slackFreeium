import { useEffect, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import { api } from '../lib/api';
import { formatDayLabel, formatTime } from '../lib/mrkdwn';
import { useContext } from 'react';
import { TimeFormat, Skeleton } from '../lib/ui';
import type { Channel, User, SearchResult } from '../types';

export function SearchModal({
  channels,
  usersById,
  onClose,
  onJumpToResult,
  onSelectChannel,
  quick,
}: {
  channels: Channel[];
  usersById: Map<string, User>;
  onClose: () => void;
  onJumpToResult: (r: SearchResult) => void;
  onSelectChannel: (id: string) => void;
  quick: boolean;
}) {
  const hour12 = useContext(TimeFormat);
  const ref = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState('');
  const [filters, setFilters] = useState({
    channel: '',
    sender: '',
    from: '',
    until: '',
    files: '',
  });
  const [results, setResults] = useState<SearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [index, setIndex] = useState(0);
  const matches = channels.filter((c) =>
    c.name.toLowerCase().includes(query.trim().toLowerCase().replace(/^#/, '')),
  );
  const active = !!query.trim() || Object.values(filters).some(Boolean);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  useEffect(() => {
    setIndex(0);
    setError('');
    setResults([]);
    setLoading(false);
    if (quick || !active) return;
    if (filters.from && filters.until && filters.from > filters.until) {
      setError('Choose an end date on or after the start date.');
      return;
    }
    const params = new URLSearchParams({ ...filters, q: query.trim() });
    for (const k of ['from', 'until'] as const)
      if (filters[k]) {
        const date = new Date(filters[k] + 'T00:00:00');
        if (k === 'until') date.setDate(date.getDate() + 1);
        params.set(k, String(date.getTime() / 1000));
      }
    let cancelled = false;
    setLoading(true);
    const timer = setTimeout(
      () =>
        api
          .search(params)
          .then((r) => {
            if (!cancelled) setResults(r.results);
          })
          .catch(() => {
            if (!cancelled) setError('Search failed. Check your connection and try again.');
          })
          .finally(() => {
            if (!cancelled) setLoading(false);
          }),
      200,
    );
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [quick, active, query, filters]);
  const rows = quick ? matches : results;
  const choose = (i: number) => {
    if (quick && matches[i]) onSelectChannel(matches[i].id);
    else if (!quick && results[i]) onJumpToResult(results[i]);
    else return;
    onClose();
  };
  return (
    <dialog
      ref={ref}
      aria-label={quick ? 'Switch channels' : 'Search archive'}
      onCancel={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="panel mt-[9vh]"
    >
      <div>
        <div className="flex items-center gap-3 border-b border-slate-200 px-4 dark:border-zinc-700">
          <Search size={18} />
          <input
            autoFocus
            aria-label={quick ? 'Find channel' : 'Search messages'}
            className="min-w-0 flex-1 py-4 text-base outline-none"
            placeholder={quick ? 'Switch to a channel' : 'Search archived messages'}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') choose(index);
              if (rows.length && ['ArrowDown', 'ArrowUp'].includes(e.key)) {
                e.preventDefault();
                const next = (index + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length;
                setIndex(next);
                ref.current?.querySelectorAll('li')[next]?.scrollIntoView({ block: 'nearest' });
              }
            }}
          />
          <button aria-label="Close search" onClick={onClose}>
            <X size={18} />
          </button>
        </div>
        {!quick && (
          <div className="grid grid-cols-2 gap-2 p-4 text-xs">
            {(['channel', 'sender'] as const).map((key) => (
              <select
                className="field"
                key={key}
                aria-label={key}
                value={filters[key]}
                onChange={(e) => setFilters({ ...filters, [key]: e.target.value })}
              >
                <option value="">{key === 'channel' ? 'All channels' : 'All senders'}</option>
                {key === 'channel'
                  ? channels.map((c) => (
                      <option key={c.id} value={c.id}>
                        #{c.name}
                      </option>
                    ))
                  : [...usersById.values()].map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.displayName || u.name}
                      </option>
                    ))}
              </select>
            ))}
            {(['from', 'until'] as const).map((key) => (
              <label key={key} className="min-w-0">
                {key === 'from' ? 'From' : 'Through'}
                <input
                  type="date"
                  className="field mt-1 w-full"
                  value={filters[key]}
                  onChange={(e) => setFilters({ ...filters, [key]: e.target.value })}
                />
              </label>
            ))}
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={!!filters.files}
                onChange={(e) => setFilters({ ...filters, files: e.target.checked ? '1' : '' })}
              />
              Has attachments
            </label>
            <button
              className="justify-self-end font-semibold"
              onClick={() =>
                setFilters({ channel: '', sender: '', from: '', until: '', files: '' })
              }
            >
              Clear filters
            </button>
          </div>
        )}
        <div className="max-h-[43dvh] overflow-y-auto p-2">
          {loading ? (
            <Skeleton rows={3} />
          ) : error ? (
            <p role="alert" className="p-4 text-rose-600 dark:text-rose-300">
              {error}
            </p>
          ) : !rows.length ? (
            <p className="p-5 text-center">
              {!active && !quick ? 'Enter a phrase or choose a filter.' : 'No matches found.'}
            </p>
          ) : (
            <ul>
              {rows.map((r, i) => (
                <li key={'ts' in r ? r.channelId + r.ts : r.id}>
                  <button
                    onClick={() => choose(i)}
                    className={
                      'block w-full rounded-lg p-3 text-left hover:bg-slate-100 dark:hover:bg-zinc-800 ' +
                      (index === i ? 'bg-sky-50 dark:bg-sky-950' : '')
                    }
                  >
                    {'ts' in r ? (
                      <>
                        <div className="flex flex-wrap gap-2 text-xs">
                          <strong>#{r.channelName}</strong>
                          {usersById.get(r.userId || '')?.displayName || r.username}
                          <span className="ml-auto">
                            {formatDayLabel(r.tsNum)} · {formatTime(r.tsNum, hour12)}
                          </span>
                        </div>
                        <p className="mt-1 line-clamp-2 break-words">
                          {r.text || r.files[0]?.name || 'Attachment'}
                        </p>
                      </>
                    ) : (
                      <>
                        # {r.name}
                        {r.isArchived ? ' · Archived' : ''}
                      </>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {results.length === 40 && (
            <p className="p-3 text-xs">
              Showing the newest 40 matches. Narrow the date range for older results.
            </p>
          )}
        </div>
      </div>
    </dialog>
  );
}
