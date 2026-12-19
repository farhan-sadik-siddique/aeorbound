import { useState } from 'react';
import { Crown, KeyRound, Sparkles, Copy, Check, LogOut } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import type { Profile } from '../../types';

interface AuthScreenProps {
  onAuthed: () => void;
}

export function AuthScreen({ onAuthed }: AuthScreenProps) {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      if (mode === 'signup') {
        const { error: signUpErr } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: { display_name: name.trim() || email.split('@')[0] },
          },
        });
        if (signUpErr) throw signUpErr;
      } else {
        const { error: signInErr } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (signInErr) throw signInErr;
      }
      onAuthed();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-md royal-card rounded-3xl p-7 sm:p-9 animate-fade-in">
        <div className="flex flex-col items-center text-center mb-7">
          <div className="w-16 h-16 rounded-full royal-seal flex items-center justify-center mb-4">
            <Crown className="w-7 h-7 text-[#f3d79b]" />
          </div>
          <p className="text-[11px] uppercase tracking-[0.28em] text-[#e6c27a]/80 mb-1">
            Private Royal Sanctuary
          </p>
          <h1 className="font-royal text-4xl font-semibold gold-text tracking-wide">
            Our Little Vault
          </h1>
          <p className="text-sm text-[#cfc5dc]/75 mt-2">
            Reserved exclusively for the two of us.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-black/35 border border-[#e6c27a]/15 mb-6">
          <button
            type="button"
            onClick={() => {
              setMode('signin');
              setError('');
            }}
            className={`py-2.5 rounded-xl text-sm font-medium transition ${
              mode === 'signin'
                ? 'gold-btn font-semibold'
                : 'text-[#cfc5dc]/80 hover:text-white'
            }`}
          >
            Enter Vault
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('signup');
              setError('');
            }}
            className={`py-2.5 rounded-xl text-sm font-medium transition ${
              mode === 'signup'
                ? 'gold-btn font-semibold'
                : 'text-[#cfc5dc]/80 hover:text-white'
            }`}
          >
            Create Key
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'signup' && (
            <div>
              <label className="block text-xs uppercase tracking-wider text-[#e6c27a]/80 mb-1.5">
                Your Name
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="How your partner calls you"
                className="w-full rounded-xl bg-black/40 border border-[#e6c27a]/20 px-4 py-3 text-sm text-white placeholder:text-white/30 focus:outline-none focus:border-[#e6c27a]"
              />
            </div>
          )}

          <div>
            <label className="block text-xs uppercase tracking-wider text-[#e6c27a]/80 mb-1.5">
              Email
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full rounded-xl bg-black/40 border border-[#e6c27a]/20 px-4 py-3 text-sm text-white placeholder:text-white/30 focus:outline-none focus:border-[#e6c27a]"
            />
          </div>

          <div>
            <label className="block text-xs uppercase tracking-wider text-[#e6c27a]/80 mb-1.5">
              Password
            </label>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="At least 6 characters"
              className="w-full rounded-xl bg-black/40 border border-[#e6c27a]/20 px-4 py-3 text-sm text-white placeholder:text-white/30 focus:outline-none focus:border-[#e6c27a]"
            />
          </div>

          {error && (
            <div className="rounded-xl bg-rose-950/60 border border-rose-400/35 px-3.5 py-2.5 text-xs text-rose-200">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full gold-btn rounded-xl py-3.5 text-sm font-semibold tracking-wide transition disabled:opacity-60 flex items-center justify-center gap-2 cursor-pointer"
          >
            <KeyRound className="w-4 h-4" />
            {loading
              ? 'Unlocking...'
              : mode === 'signin'
              ? 'Unlock Our Vault'
              : 'Mint My Vault Key'}
          </button>
        </form>
      </div>
    </div>
  );
}

interface PairingScreenProps {
  profile: Profile;
  onPaired: () => void;
  onSignOut: () => void;
}

export function PairingScreen({ profile, onPaired, onSignOut }: PairingScreenProps) {
  const [inviteCode, setInviteCode] = useState<string>('');
  const [joinInput, setJoinInput] = useState<string>('');
  const [copied, setCopied] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function handleCreateCode() {
    setError('');
    setNotice('');
    setLoading(true);
    try {
      const { data, error: rpcErr } = await supabase.rpc('create_couple_invite');
      if (rpcErr) throw rpcErr;
      const code = (data as { code?: string })?.code ?? '';
      setInviteCode(code);
      setNotice('Share this 6-character royal key with your partner.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create invite code.');
    } finally {
      setLoading(false);
    }
  }

  async function handleJoin(e: React.FormEvent) {
    e.preventDefault();
    if (!joinInput.trim()) return;
    setError('');
    setNotice('');
    setLoading(true);
    try {
      const { error: rpcErr } = await supabase.rpc('join_couple_with_code', {
        invite_code: joinInput.trim().toUpperCase(),
      });
      if (rpcErr) throw rpcErr;
      onPaired();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not pair with that code.');
    } finally {
      setLoading(false);
    }
  }

  function copyCode() {
    if (!inviteCode) return;
    navigator.clipboard.writeText(inviteCode);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  }

  return (
    <div className="min-h-screen flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-md royal-card rounded-3xl p-7 sm:p-8 animate-fade-in">
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-2.5">
            <Crown className="w-5 h-5 text-[#e6c27a]" />
            <span className="font-royal text-2xl gold-text font-semibold">
              Link Your Vault
            </span>
          </div>
          <button
            type="button"
            onClick={onSignOut}
            className="text-xs text-[#cfc5dc]/70 hover:text-white flex items-center gap-1 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" /> Sign out
          </button>
        </div>

        <p className="text-sm text-[#cfc5dc]/85 mb-6 leading-relaxed">
          Welcome, <span className="text-[#f6e2b3] font-semibold">{profile.display_name}</span>.
          Link your two accounts to open your shared midnight vault — only the two of you can enter.
        </p>

        {/* Option 1: Create Code */}
        <div className="rounded-2xl bg-black/35 border border-[#e6c27a]/20 p-5 mb-5">
          <p className="text-xs uppercase tracking-widest text-[#e6c27a] mb-2">
            Option 1 · Invite Your Partner
          </p>
          {inviteCode ? (
            <div className="flex items-center justify-between gap-3 bg-[#150e28] border border-[#e6c27a]/40 rounded-xl px-4 py-3">
              <span className="font-mono text-2xl tracking-[0.28em] text-[#f6e2b3] font-bold">
                {inviteCode}
              </span>
              <button
                type="button"
                onClick={copyCode}
                className="px-3 py-1.5 rounded-lg bg-[#e6c27a]/15 text-[#f6e2b3] text-xs font-medium flex items-center gap-1.5 hover:bg-[#e6c27a]/25 cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Copied' : 'Copy'}
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={handleCreateCode}
              disabled={loading}
              className="w-full gold-btn rounded-xl py-3 text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              <Sparkles className="w-4 h-4" />
              Generate 6-Character Royal Key
            </button>
          )}
          {inviteCode && (
            <button
              type="button"
              onClick={onPaired}
              className="mt-3 w-full py-2.5 rounded-xl border border-[#e6c27a]/30 text-xs text-[#f6e2b3] hover:bg-[#e6c27a]/10 cursor-pointer"
            >
              Partner already entered it? Enter Vault →
            </button>
          )}
        </div>

        {/* Option 2: Join with Code */}
        <form
          onSubmit={handleJoin}
          className="rounded-2xl bg-black/35 border border-[#e6c27a]/20 p-5"
        >
          <p className="text-xs uppercase tracking-widest text-[#e6c27a] mb-2">
            Option 2 · Enter Partner&apos;s Key
          </p>
          <div className="flex gap-2">
            <input
              type="text"
              maxLength={6}
              value={joinInput}
              onChange={(e) => setJoinInput(e.target.value.toUpperCase())}
              placeholder="A7X9K2"
              className="flex-1 rounded-xl bg-[#150e28] border border-[#e6c27a]/25 px-3.5 py-2.5 font-mono text-center tracking-[0.25em] text-base uppercase text-white placeholder:text-white/25 focus:outline-none focus:border-[#e6c27a]"
            />
            <button
              type="submit"
              disabled={loading || joinInput.trim().length < 6}
              className="gold-btn rounded-xl px-5 py-2.5 text-sm font-semibold disabled:opacity-50 cursor-pointer"
            >
              Join
            </button>
          </div>
        </form>

        {notice && (
          <p className="mt-4 text-xs text-amber-200/90 text-center">{notice}</p>
        )}
        {error && (
          <div className="mt-4 rounded-xl bg-rose-950/60 border border-rose-400/35 px-3.5 py-2.5 text-xs text-rose-200">
            {error}
          </div>
        )}
      </div>
    </div>
  );
}
