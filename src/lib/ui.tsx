import { createContext, useEffect, useState } from 'react';

export const TimeFormat = createContext(true);
export function read<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem('sf-' + key) || 'null') ?? fallback;
  } catch {
    return fallback;
  }
}
export function save(key: string, value: unknown) {
  try {
    localStorage.setItem('sf-' + key, JSON.stringify(value));
  } catch {
    /* Private browsing */
  }
}
export function usePreference<T>(key: string, initial: T) {
  const [value, set] = useState<T>(() => read(key, initial));
  useEffect(() => save(key, value), [key, value]);
  return [value, set] as const;
}
export function notify(message: string) {
  window.dispatchEvent(new CustomEvent('archive-notice', { detail: message }));
}
export async function copy(text: string, label: string) {
  try {
    await navigator.clipboard.writeText(text);
    notify(label + ' copied');
  } catch {
    notify('Clipboard unavailable. Check browser permissions.');
  }
}
export function Toast() {
  const [message, set] = useState('');
  useEffect(() => {
    let timer: number;
    function show(e: Event) {
      set((e as CustomEvent).detail);
      clearTimeout(timer);
      timer = window.setTimeout(() => set(''), 4000);
    }
    window.addEventListener('archive-notice', show);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('archive-notice', show);
    };
  }, []);
  return message ? (
    <div
      role="status"
      className="fixed bottom-6 left-1/2 z-[90] w-max max-w-[90vw] -translate-x-1/2 rounded-lg bg-slate-900 px-4 py-3 text-sm text-white shadow-xl ring-1 ring-white/20"
    >
      {message}
    </div>
  ) : null;
}
export function Skeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div
      role="status"
      aria-label="Loading"
      className="w-full space-y-6 p-5 motion-safe:animate-pulse"
    >
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex gap-3">
          <div className="size-9 rounded-lg bg-slate-200 dark:bg-zinc-700" />
          <div className="flex-1 space-y-2">
            <div className="h-3 w-28 rounded bg-slate-200 dark:bg-zinc-700" />
            <div
              className="h-3 rounded bg-slate-100 dark:bg-zinc-800"
              style={{ width: 55 + (i % 3) * 15 + '%' }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}
