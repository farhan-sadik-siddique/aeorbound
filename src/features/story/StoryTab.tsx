import { useState } from 'react';
import type { Profile } from '../../types';
import { useI18n } from '../../i18n';
import { Tabs } from '../../ui';
import { LettersTab } from './letters/LettersTab';
import { TimelineView } from './timeline/TimelineView';
import { WeeklyReflectionsView } from './rituals/WeeklyReflectionsView';
import { MonthlyReviewsView } from './reviews/MonthlyReviewsView';
import { AgreementsView } from './reviews/AgreementsView';
import { RepairView } from './repair/RepairView';

export type StorySubTab =
  | 'letters'
  | 'timeline'
  | 'reflections'
  | 'reviews'
  | 'agreements'
  | 'repair';

interface StoryTabProps {
  coupleId: string;
  coupleTimezone: string;
  todayIso: string;
  me: Profile;
  partner: Profile | null;
  initialSubTab?: StorySubTab;
  onOpenGuide?: (guideId: string) => void;
}

export function StoryTab({
  coupleId,
  coupleTimezone,
  todayIso,
  me,
  partner,
  initialSubTab = 'letters',
  onOpenGuide,
}: StoryTabProps) {
  const { t } = useI18n();
  const [subTab, setSubTab] = useState<StorySubTab>(initialSubTab);

  const storyTabs: ReadonlyArray<{ key: StorySubTab; label: string }> = [
    { key: 'letters', label: t('story.tab.letters') },
    { key: 'timeline', label: t('story.tab.timeline') },
    { key: 'reflections', label: t('story.tab.reflections') },
    { key: 'reviews', label: t('story.tab.reviews') },
    { key: 'agreements', label: t('story.tab.agreements') },
    { key: 'repair', label: t('story.tab.repair') },
  ];

  return (
    <div className="space-y-4 sm:space-y-5 pb-8">
      <div className="space-y-0.5">
        <h2 className="font-display text-3xl font-semibold text-fg break-words">{t('story.title')}</h2>
        <p className="text-xs text-muted break-words">
          {t('story.subtitle')}
        </p>
      </div>

      <Tabs
        items={storyTabs}
        value={subTab}
        onChange={setSubTab}
        ariaLabel="Story sections"
      />

      {subTab === 'letters' && (
        <LettersTab
          coupleId={coupleId}
          coupleTimezone={coupleTimezone}
          todayIso={todayIso}
          me={me}
          partner={partner}
        />
      )}

      {subTab === 'timeline' && (
        <TimelineView coupleId={coupleId} todayIso={todayIso} me={me} />
      )}

      {subTab === 'reflections' && (
        <WeeklyReflectionsView
          coupleId={coupleId}
          todayIso={todayIso}
          me={me}
          partner={partner}
        />
      )}

      {subTab === 'reviews' && (
        <MonthlyReviewsView
          coupleId={coupleId}
          todayIso={todayIso}
          me={me}
          partner={partner}
        />
      )}

      {subTab === 'agreements' && (
        <AgreementsView
          coupleId={coupleId}
          todayIso={todayIso}
          me={me}
          partner={partner}
        />
      )}

      {subTab === 'repair' && (
        <RepairView
          coupleId={coupleId}
          todayIso={todayIso}
          me={me}
          partner={partner}
          onOpenGuide={onOpenGuide}
        />
      )}
    </div>
  );
}
