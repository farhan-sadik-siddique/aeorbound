import { useState } from 'react';
import type { Profile } from '../../types';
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
}

const STORY_TABS: ReadonlyArray<{ key: StorySubTab; label: string }> = [
  { key: 'letters', label: 'Letters' },
  { key: 'timeline', label: 'Timeline' },
  { key: 'reflections', label: 'Reflections' },
  { key: 'reviews', label: 'Reviews' },
  { key: 'agreements', label: 'Agreements' },
  { key: 'repair', label: 'Repair' },
];

export function StoryTab({
  coupleId,
  coupleTimezone,
  todayIso,
  me,
  partner,
  initialSubTab = 'letters',
}: StoryTabProps) {
  const [subTab, setSubTab] = useState<StorySubTab>(initialSubTab);

  return (
    <div className="space-y-5 pb-8">
      <div>
        <h2 className="font-display text-3xl font-semibold text-fg">Story</h2>
        <p className="text-xs text-muted">
          Letters, dated records, and what you choose to keep.
        </p>
      </div>

      <Tabs
        items={STORY_TABS}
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
        />
      )}
    </div>
  );
}
