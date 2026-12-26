import { AlertCircle } from 'lucide-react';
import { AeorboundEmblem } from '../ui/AeorboundEmblem';

export function ScreenFallback({ label }: { label: string }) {
  return (
    <div className="surface-card rounded-2xl p-6 text-center text-xs text-muted">{label}</div>
  );
}

export function MissingConfigScreen({ title }: { title: string }) {
  return (
    <div className="min-h-screen flex items-center justify-center p-6 bg-page text-fg">
      <div className="max-w-md surface-card rounded-2xl p-6 text-center space-y-3">
        <AlertCircle className="w-8 h-8 text-accent mx-auto" />
        <h1 className="font-display text-2xl text-fg">{title}</h1>
        <p className="text-sm text-muted leading-relaxed">
          Create <code className="text-accent">.env.local</code> in your project folder with{' '}
          <code className="text-accent">VITE_SUPABASE_URL</code> and{' '}
          <code className="text-accent">VITE_SUPABASE_ANON_KEY</code>, then restart{' '}
          <code className="text-accent">npm run dev</code>.
        </p>
      </div>
    </div>
  );
}

export function OpeningScreen({ label }: { label: string }) {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-3 bg-page text-fg">
      <div className="w-16 h-16 rounded-full emblem-ring flex items-center justify-center animate-fade-in">
        <AeorboundEmblem className="w-9 h-9" />
      </div>
      <p className="font-display text-xl text-muted tracking-wide">{label}</p>
    </div>
  );
}
