import { AuthScreen, PairingScreen } from '../features/auth/AuthPair';
import type { Profile } from '../types';
import { MissingConfigScreen, OpeningScreen } from './ScreenFallback';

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
    return <AuthScreen onAuthed={onAuthed} />;
  }

  if (!coupleId || !partner) {
    return (
      <PairingScreen
        profile={me}
        onPaired={onPaired}
        onSignOut={onSignOut}
      />
    );
  }

  return null;
}
