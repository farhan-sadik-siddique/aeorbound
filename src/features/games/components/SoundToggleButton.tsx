import { useEffect, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import { useI18n } from '../../../i18n';
import {
  isGamesMuted,
  subscribeGamesMuted,
  toggleGamesMuted,
} from '../lib/soundEngine';

export function SoundToggleButton() {
  const { t } = useI18n();
  const [muted, setMuted] = useState<boolean>(() => isGamesMuted());

  useEffect(() => subscribeGamesMuted(setMuted), []);

  return (
    <button
      type="button"
      onClick={() => setMuted(toggleGamesMuted())}
      aria-pressed={muted}
      aria-label={muted ? t('games.soundUnmuteAria') : t('games.soundMuteAria')}
      title={muted ? t('games.soundOff') : t('games.soundOn')}
      className={`min-w-[44px] min-h-[44px] rounded-xl border flex items-center justify-center cursor-pointer transition-colors ${
        muted
          ? 'bg-surface border-line text-muted hover:text-fg hover:border-accent'
          : 'bg-raised border-accent text-accent hover:opacity-90'
      }`}
    >
      {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
    </button>
  );
}
