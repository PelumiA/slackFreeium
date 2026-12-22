export const SLACK_EMOJIS: Record<string, string> = {
  '+1': '👍',
  thumbsup: '👍',
  '-1': '👎',
  thumbsdown: '👎',
  heart: '❤️',
  fire: '🔥',
  rocket: '🚀',
  tada: '🎉',
  eyes: '👀',
  smile: '😄',
  grinning: '😀',
  joy: '😂',
  thinking_face: '🤔',
  white_check_mark: '✅',
  heavy_check_mark: '✔️',
  x: '❌',
  warning: '⚠️',
  star: '⭐',
  sparkles: '✨',
  wave: '👋',
  clap: '👏',
  raised_hands: '🙌',
  pray: '🙏',
  ok_hand: '👌',
  point_right: '👉',
  bulb: '💡',
  memo: '📝',
  bug: '🐛',
  wrench: '🔧',
  ship: '🚢',
  lock: '🔒',
  bell: '🔔',
  calendar: '📅',
  party_popper: '🎉',
  '100': '💯',
  partying_face: '🥳',
  sob: '😭',
  sweat_smile: '😅',
  slightly_smiling_face: '🙂',
  shrug: '🤷',
  coffee: '☕',
  saluting_face: '🫡',
  hourglass: '⌛',
  zap: '⚡',
};

export function resolveEmoji(name: string): string {
  const clean = name.replace(/::skin-tone-\d+$/, '');
  return SLACK_EMOJIS[clean] || `:${name}:`;
}

export function formatTime(tsNum: number,hour12?:boolean): string {
  const d = new Date(tsNum * 1000);
  return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', hour12 });
}

export function formatDayLabel(tsNum: number): string {
  const d = new Date(tsNum * 1000);
  const now = new Date();
  const sameDay = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();

  if (sameDay(d, now)) return 'Today';
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (sameDay(d, yesterday)) return 'Yesterday';

  return d.toLocaleDateString([], {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    ...(d.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}),
  });
}

export function formatRelativeTime(unixSec: number): string {
  const diff = Math.floor(Date.now() / 1000) - unixSec;
  if (diff < 60) return 'just now';
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  const days = Math.floor(diff / 86400);
  if (days < 30) return `${days}d ago`;
  return new Date(unixSec * 1000).toLocaleDateString();
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function decodeHtmlEntities(str: string): string {
  return str.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
}
