import { Archive, Loader2, Lock } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { api } from '../lib/api';

interface LoginScreenProps {
  workspaceName: string;
  onSuccess: () => void;
}

export function LoginScreen({ workspaceName, onSuccess }: LoginScreenProps) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await api.login(password);
      onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-full items-center justify-center bg-[#1e1629] px-4">
      <div className="w-full max-w-sm rounded-2xl border border-white/10 bg-[#261d33] p-7 shadow-2xl">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/10 text-white">
            <Archive className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-[18px] font-bold tracking-tight text-white">{workspaceName}</h1>
            <p className="text-[12.5px] text-white/60">Private Slack archive</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="archive-password"
              className="mb-1.5 flex items-center gap-1.5 text-[12.5px] font-medium text-white/80"
            >
              <Lock className="h-3.5 w-3.5" />
              Access password
            </label>
            <input
              id="archive-password"
              type="password"
              required
              autoFocus
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter archive password"
              className="w-full rounded-lg border border-white/15 bg-black/25 px-3.5 py-2.5 text-[14px] text-white placeholder-white/40 outline-none focus:border-sky-400 focus:ring-2 focus:ring-sky-400/20"
            />
          </div>

          {error && (
            <div className="rounded-lg border border-rose-500/30 bg-rose-500/15 px-3 py-2 text-[13px] text-rose-200">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-[#1264A3] px-4 py-2.5 text-[14px] font-semibold text-white transition-colors hover:bg-[#1674bc] disabled:opacity-60"
          >
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            Open archive
          </button>
        </form>
      </div>
    </div>
  );
}
