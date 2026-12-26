import { useState } from 'react';
import { KeyRound, UserPlus, Copy, Check, LogOut } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { AeorboundEmblem } from '../../ui/AeorboundEmblem';
import { useI18n } from '../../i18n';
import type { Profile } from '../../types';

interface AuthScreenProps {
  onAuthed: () => void;
}

export function AuthScreen({ onAuthed }: AuthScreenProps) {
  const { t } = useI18n();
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
    <div className="min-h-screen flex items-center justify-center px-4 py-10 bg-page text-fg">
      <div className="w-full max-w-md surface-card rounded-2xl p-7 sm:p-9 animate-fade-in">
        <div className="flex flex-col items-center text-center mb-7">
          <div className="w-16 h-16 rounded-full emblem-ring flex items-center justify-center mb-4">
            <AeorboundEmblem className="w-9 h-9" />
          </div>
          <p className="text-[11px] uppercase tracking-[0.22em] text-muted mb-1">
            {t('auth.tagline')}
          </p>
          <h1 className="font-display text-4xl font-semibold text-fg tracking-tight">
            {t('app.name')}
          </h1>
          <p className="text-sm text-muted mt-2">
            Reserved for the two of you.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-page border border-line mb-6">
          <button
            type="button"
            onClick={() => {
              setMode('signin');
              setError('');
            }}
            className={`min-h-[44px] py-2.5 rounded-lg text-sm font-medium transition duration-[var(--duration-fast)] ease-slow cursor-pointer ${
              mode === 'signin'
                ? 'btn-primary font-semibold'
                : 'text-muted hover:text-fg'
            }`}
          >
            {t('auth.signIn')}
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('signup');
              setError('');
            }}
            className={`min-h-[44px] py-2.5 rounded-lg text-sm font-medium transition duration-[var(--duration-fast)] ease-slow cursor-pointer ${
              mode === 'signup'
                ? 'btn-primary font-semibold'
                : 'text-muted hover:text-fg'
            }`}
          >
            {t('auth.createAccount')}
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'signup' && (
            <div>
              <label className="block text-xs text-muted mb-1.5">
                Your name
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="How your partner calls you"
                className="w-full min-h-[44px] rounded-xl bg-page border border-line px-4 py-3 text-base text-fg placeholder:text-muted focus:border-accent"
              />
            </div>
          )}

          <div>
            <label className="block text-xs text-muted mb-1.5">
              Email
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full min-h-[44px] rounded-xl bg-page border border-line px-4 py-3 text-base text-fg placeholder:text-muted focus:border-accent"
            />
          </div>

          <div>
            <label className="block text-xs text-muted mb-1.5">
              Password
            </label>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="At least 6 characters"
              className="w-full min-h-[44px] rounded-xl bg-page border border-line px-4 py-3 text-base text-fg placeholder:text-muted focus:border-accent"
            />
          </div>

          {error && (
            <div className="rounded-xl bg-accent-alt border border-line px-3.5 py-2.5 text-xs text-fg">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full min-h-[44px] btn-primary rounded-xl py-3 text-sm font-semibold disabled:opacity-60 flex items-center justify-center gap-2 cursor-pointer"
          >
            <KeyRound className="w-4 h-4" />
            {loading
              ? 'Signing in...'
              : mode === 'signin'
              ? 'Sign in'
              : 'Create account'}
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
  const { t } = useI18n();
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
      setNotice(t('auth.shareCode'));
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
    <div className="min-h-screen flex items-center justify-center px-4 py-10 bg-page text-fg">
      <div className="w-full max-w-md surface-card rounded-2xl p-7 sm:p-8 animate-fade-in">
        <div className="flex items-center justify-between mb-6 gap-2">
          <div className="flex items-center gap-2.5">
            <AeorboundEmblem className="w-6 h-6 shrink-0" />
            <span className="font-display text-2xl text-fg font-semibold">
              {t('auth.connectTitle')}
            </span>
          </div>
          <button
            type="button"
            onClick={onSignOut}
            className="min-h-[44px] px-2 text-xs text-muted hover:text-fg flex items-center gap-1 shrink-0 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" /> {t('common.signOut')}
          </button>
        </div>

        <p className="text-sm text-muted mb-6 leading-relaxed">
          Welcome, <span className="text-fg font-semibold">{profile.display_name}</span>.{' '}
          {t('auth.connectBody')}
        </p>

        {/* Option 1: Create Code */}
        <div className="rounded-xl bg-raised border border-line p-5 mb-5">
          <p className="text-xs text-accent mb-2">
            Option 1: invite your partner
          </p>
          {inviteCode ? (
            <div className="flex items-center justify-between gap-3 bg-page border border-line rounded-xl px-4 py-3">
              <span className="font-mono text-2xl tracking-[0.28em] text-fg font-bold">
                {inviteCode}
              </span>
              <button
                type="button"
                onClick={copyCode}
                className="min-h-[44px] px-3 py-1.5 rounded-lg btn-secondary text-xs font-medium flex items-center gap-1.5 cursor-pointer"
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
              className="w-full min-h-[44px] btn-primary rounded-xl py-3 text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              <UserPlus className="w-4 h-4" />
              {t('auth.createInvite')}
            </button>
          )}
          {inviteCode && (
            <button
              type="button"
              onClick={onPaired}
              className="mt-3 w-full min-h-[44px] py-2.5 rounded-xl btn-secondary text-xs text-fg cursor-pointer"
            >
              {t('auth.continueAfterPair')}
            </button>
          )}
        </div>

        {/* Option 2: Join with Code */}
        <form
          onSubmit={handleJoin}
          className="rounded-xl bg-raised border border-line p-5"
        >
          <p className="text-xs text-accent mb-2">
            Option 2: enter your partner&apos;s code
          </p>
          <div className="flex gap-2">
            <input
              type="text"
              maxLength={6}
              value={joinInput}
              onChange={(e) => setJoinInput(e.target.value.toUpperCase())}
              placeholder="A7X9K2"
              className="flex-1 min-h-[44px] rounded-xl bg-page border border-line px-3.5 py-2.5 font-mono text-center tracking-[0.25em] text-base uppercase text-fg placeholder:text-muted focus:border-accent"
            />
            <button
              type="submit"
              disabled={loading || joinInput.trim().length < 6}
              className="min-h-[44px] btn-primary rounded-xl px-5 py-2.5 text-sm font-semibold disabled:opacity-50 cursor-pointer"
            >
              Join
            </button>
          </div>
        </form>

        {notice && (
          <p className="mt-4 text-xs text-accent text-center">{notice}</p>
        )}
        {error && (
          <div className="mt-4 rounded-xl bg-accent-alt border border-line px-3.5 py-2.5 text-xs text-fg">
            {error}
          </div>
        )}
      </div>
    </div>
  );
}
