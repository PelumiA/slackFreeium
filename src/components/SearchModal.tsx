import { Hash, Loader2, Search, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';
import { formatDayLabel, formatTime } from '../lib/mrkdwn';
import type { SearchResult, User } from '../types';

interface SearchModalProps {
  open: boolean;
  usersById: Map<string, User>;
  onClose: () => void;
  onJumpToResult: (result: SearchResult) => void;
}

export function SearchModal({ open, usersById, onClose, onJumpToResult }: SearchModalProps) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 20);
    } else {
      setQuery('');
      setResults([]);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    if (!trimmed) {
      setResults([]);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    const timer = setTimeout(() => {
      api
        .search(trimmed)
        .then((res) => {
          if (!cancelled) setResults(res.results);
        })
        .catch(() => {
          if (!cancelled) setResults([]);
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 180);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 px-4 pt-20 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl dark:border-zinc-700 dark:bg-[#1F2227]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-slate-200 px-4 py-3 dark:border-zinc-700">
          <Search className="h-4.5 w-4.5 shrink-0 text-slate-400" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search all archived messages (FTS5)..."
            className="flex-1 bg-transparent text-[15px] text-slate-900 placeholder-slate-400 outline-none dark:text-white dark:placeholder-zinc-500"
          />
          {loading && <Loader2 className="h-4 w-4 animate-spin text-slate-400" />}
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="scroll-subtle max-h-[60vh] overflow-y-auto p-2">
          {!query.trim() ? (
            <div className="px-3 py-8 text-center text-[13.5px] text-slate-500 dark:text-zinc-400">
              Type a keyword to search across every archived channel and thread.
            </div>
          ) : results.length === 0 && !loading ? (
            <div className="px-3 py-8 text-center text-[13.5px] text-slate-500 dark:text-zinc-400">
              No matches found for &ldquo;{query}&rdquo;.
            </div>
          ) : (
            <ul className="space-y-1">
              {results.map((r) => {
                const user = r.userId ? usersById.get(r.userId) : undefined;
                const author = user?.displayName || r.username || r.userId || 'Unknown';
                return (
                  <li key={`${r.channelId}-${r.ts}`}>
                    <button
                      type="button"
                      onClick={() => {
                        onJumpToResult(r);
                        onClose();
                      }}
                      className="w-full cursor-pointer rounded-lg px-3 py-2.5 text-left transition-colors hover:bg-slate-100 dark:hover:bg-zinc-800"
                    >
                      <div className="mb-1 flex items-center gap-2 text-[12px] text-slate-500 dark:text-zinc-400">
                        <span className="inline-flex items-center gap-0.5 rounded bg-slate-100 px-1.5 py-0.5 font-medium text-slate-700 dark:bg-zinc-800 dark:text-zinc-300">
                          <Hash className="h-3 w-3" />
                          {r.channelName}
                        </span>
                        <span className="font-semibold text-slate-800 dark:text-zinc-200">
                          {author}
                        </span>
                        <span className="ml-auto tabular-nums">
                          {formatDayLabel(r.tsNum)}, {formatTime(r.tsNum)}
                        </span>
                      </div>
                      <p className="line-clamp-2 text-[13.5px] text-slate-700 dark:text-zinc-300">
                        {r.text}
                      </p>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
