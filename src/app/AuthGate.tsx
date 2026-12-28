import { Suspense, lazy } from 'react';
import type { Profile } from '../types';
import { MissingConfigScreen, OpeningScreen } from './ScreenFallback';

const LazyAuthScreen = lazy(() =>
  import('../features/auth/AuthPair').then((m) => ({ default: m.AuthScreen }))
);
const LazyPairingScreen = lazy(() =>
  import('../features/auth/AuthPair').then((m) => ({ default: m.PairingScreen }))
);

interface AuthGateProps {
  hasConfig: boolean;
  loading: boolean;
  userId: string | null;
  me: Profile | null;
  coupleId: string | null;
  partner: Profile | null;
  missingEnvTitle: string;
  openingLabel: string;
  onAuthed: () => void;
  onPaired: () => void;
  onSignOut: () => void;
}

export function AuthGate({
  hasConfig,
  loading,
  userId,
  me,
  coupleId,
  partner,
  missingEnvTitle,
  openingLabel,
  onAuthed,
  onPaired,
  onSignOut,
}: AuthGateProps) {
  if (!hasConfig) {
    return <MissingConfigScreen title={missingEnvTitle} />;
  }

  if (loading) {
    return <OpeningScreen label={openingLabel} />;
  }

  if (!userId || !me) {
    return (
      <Suspense fallback={<OpeningScreen label={openingLabel} />}>
        <LazyAuthScreen onAuthed={onAuthed} />
      </Suspense>
    );
  }

  if (!coupleId || !partner) {
    return (
      <Suspense fallback={<OpeningScreen label={openingLabel} />}>
        <LazyPairingScreen
          profile={me}
          onPaired={onPaired}
          onSignOut={onSignOut}
        />
      </Suspense>
    );
  }

  return null;
}
