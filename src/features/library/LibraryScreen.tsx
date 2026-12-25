import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  BookOpen,
  ExternalLink,
  Search,
} from 'lucide-react';
import { useI18n } from '../../i18n';
import { Button, Card, EmptyState, Tabs } from '../../ui';
import { SafeMarkdown } from './SafeMarkdown';
import {
  addGuideBookmark,
  fetchMyGuideBookmarks,
  removeGuideBookmark,
} from './bookmarksRepo';
import { buildGuideSearchIndex } from './guideSearch';
import { loadBengaliGlossary, loadGuidesForLanguage } from './loadGuides';
import type { GlossaryEntry, GuideDocument } from './types';

export interface LibraryScreenProps {
  userId: string;
  initialGuideId?: string | null;
  onBack: () => void;
}

type LibraryFilter = 'all' | 'bookmarked' | 'glossary';

export default function LibraryScreen({
  userId,
  initialGuideId = null,
  onBack,
}: LibraryScreenProps) {
  const { t, language, formatNumber, formatDate } = useI18n();
  const [guides, setGuides] = useState<GuideDocument[]>([]);
  const [glossary, setGlossary] = useState<GlossaryEntry[]>([]);
  const [bookmarks, setBookmarks] = useState<Set<string>>(() => new Set());
  const [selectedId, setSelectedId] = useState<string | null>(initialGuideId);
  const [filter, setFilter] = useState<LibraryFilter>('all');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [bookmarkError, setBookmarkError] = useState<string | null>(null);

  useEffect(() => {
    setSelectedId(initialGuideId);
  }, [initialGuideId]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    void Promise.all([
      loadGuidesForLanguage(language),
      fetchMyGuideBookmarks(userId).catch(() => new Set<string>()),
      language === 'bn' ? loadBengaliGlossary() : Promise.resolve([]),
    ])
      .then(([loadedGuides, loadedBookmarks, loadedGlossary]) => {
        if (!active) return;
        setGuides(loadedGuides);
        setBookmarks(loadedBookmarks);
        setGlossary(loadedGlossary);
      })
      .catch(() => {
        if (!active) return;
        setError(t('library.loadError'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
    // Clear memory-only bookmarks when unmounted or user changes (including sign-out).
  }, [language, userId, t]);

  const searchIndex = useMemo(() => buildGuideSearchIndex(guides), [guides]);

  const visibleGuides = useMemo(() => {
    const matched = searchIndex.search(query);
    if (filter === 'bookmarked') {
      return matched.filter((g) => bookmarks.has(g.id));
    }
    return matched;
  }, [searchIndex, query, filter, bookmarks]);

  const activeGuide = selectedId
    ? guides.find((g) => g.id === selectedId) ?? null
    : null;

  async function toggleBookmark(guideId: string) {
    setBookmarkError(null);
    const currentlySaved = bookmarks.has(guideId);
    try {
      if (currentlySaved) {
        await removeGuideBookmark(userId, guideId);
        setBookmarks((prev) => {
          const next = new Set(prev);
          next.delete(guideId);
          return next;
        });
      } else {
        await addGuideBookmark(userId, guideId);
        setBookmarks((prev) => {
          const next = new Set(prev);
          next.add(guideId);
          return next;
        });
      }
    } catch {
      setBookmarkError(t('library.bookmarkError'));
    }
  }

  const filterItems: ReadonlyArray<{ key: LibraryFilter; label: string }> =
    language === 'bn'
      ? [
          { key: 'all', label: t('library.filterAll') },
          { key: 'bookmarked', label: t('library.filterBookmarked') },
          { key: 'glossary', label: t('library.glossaryTitle') },
        ]
      : [
          { key: 'all', label: t('library.filterAll') },
          { key: 'bookmarked', label: t('library.filterBookmarked') },
        ];

  if (activeGuide) {
    const isBookmarked = bookmarks.has(activeGuide.id);
    return (
      <div className="space-y-4 pb-8">
        <div className="flex items-center justify-between gap-2">
          <Button variant="ghost" onClick={() => setSelectedId(null)} className="px-2 text-xs">
            <ArrowLeft className="w-4 h-4" /> {t('library.backToList')}
          </Button>
          <Button
            variant={isBookmarked ? 'primary' : 'secondary'}
            onClick={() => void toggleBookmark(activeGuide.id)}
            aria-label={t('library.bookmarkAria', { title: activeGuide.title })}
            className="text-xs px-3"
          >
            {isBookmarked ? (
              <>
                <BookmarkCheck className="w-4 h-4" /> {t('library.bookmarked')}
              </>
            ) : (
              <>
                <Bookmark className="w-4 h-4" /> {t('library.bookmark')}
              </>
            )}
          </Button>
        </div>

        {bookmarkError && (
          <p
            role="alert"
            className="text-xs text-fg bg-accent-alt border border-line rounded-xl px-3 py-2"
          >
            {bookmarkError}
          </p>
        )}

        <Card as="article" className="space-y-4 p-5">
          <header className="space-y-2 border-b border-line pb-4">
            <div className="flex flex-wrap gap-2">
              {activeGuide.translation_status === 'draft' && (
                <span className="text-[11px] font-medium px-2.5 py-1 rounded-full bg-accent-alt text-fg border border-line">
                  {t('library.translationDraft')}
                </span>
              )}
              <span className="text-[11px] font-medium px-2.5 py-1 rounded-full bg-raised text-muted border border-line">
                {t('library.clinicianNote')}
              </span>
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold text-fg break-words">
              {activeGuide.title}
            </h2>
            <p className="text-xs text-muted break-words">{activeGuide.summary}</p>
            <p className="text-[11px] text-muted tabular-nums">
              {t('library.lastReviewed', { date: formatDate(activeGuide.last_reviewed) })}
            </p>
          </header>

          <section className="rounded-xl bg-page border border-line p-3.5 space-y-1">
            <p className="text-xs font-semibold text-accent">{t('library.educationalTitle')}</p>
            <p className="text-xs text-muted break-words">{activeGuide.what_this_is_not}</p>
          </section>

          <SafeMarkdown markdown={activeGuide.body} />

          <section className="pt-4 border-t border-line space-y-2">
            <h3 className="font-display text-lg font-semibold text-fg">
              {t('library.sourcesTitle')}
            </h3>
            <ul className="space-y-1.5 text-xs">
              {activeGuide.sources.map((src) => (
                <li key={src.url} className="break-words">
                  <a
                    href={src.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-accent underline hover:opacity-85"
                  >
                    <span>
                      {src.publisher}: {src.label}
                    </span>
                    <ExternalLink className="w-3 h-3 shrink-0" />
                  </a>
                </li>
              ))}
            </ul>
          </section>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-5 pb-8">
      <div className="flex items-start gap-3">
        <button
          type="button"
          onClick={onBack}
          aria-label={t('common.back')}
          className="min-w-[44px] min-h-[44px] rounded-xl bg-raised border border-line hover:border-accent flex items-center justify-center text-fg cursor-pointer shrink-0"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
        <div className="min-w-0">
          <h2 className="font-display text-3xl font-semibold text-fg break-words">
            {t('library.title')}
          </h2>
          <p className="text-xs text-muted break-words">{t('library.subtitle')}</p>
        </div>
      </div>

      <Tabs
        items={filterItems}
        value={filter}
        onChange={setFilter}
        ariaLabel={t('library.title')}
      />

      {filter !== 'glossary' && (
        <div className="relative">
          <Search className="w-4 h-4 text-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('library.searchPlaceholder')}
            aria-label={t('library.searchAria')}
            className="w-full min-h-[44px] rounded-xl bg-surface border border-line pl-10 pr-3.5 py-2 text-base text-fg placeholder:text-muted focus:border-accent"
          />
        </div>
      )}

      {bookmarkError && (
        <p
          role="alert"
          className="text-xs text-fg bg-accent-alt border border-line rounded-xl px-3 py-2"
        >
          {bookmarkError}
        </p>
      )}

      {loading ? (
        <Card className="p-6 text-center text-xs text-muted">{t('library.loading')}</Card>
      ) : error ? (
        <Card role="alert" className="p-4 text-xs text-fg bg-accent-alt">
          {error}
        </Card>
      ) : filter === 'glossary' ? (
        <div className="space-y-2.5">
          {glossary.map((entry) => (
            <Card key={entry.en} className="space-y-1">
              <p className="text-sm font-semibold text-fg break-words">
                {entry.bn} <span className="text-xs font-normal text-muted">({entry.en})</span>
              </p>
              <p className="text-xs text-muted break-words">{entry.note}</p>
            </Card>
          ))}
        </div>
      ) : visibleGuides.length === 0 ? (
        <EmptyState
          icon={<BookOpen className="w-6 h-6 text-accent" />}
          title={filter === 'bookmarked' ? t('library.emptyBookmarks') : t('library.emptyAll')}
        />
      ) : (
        <div className="space-y-2.5">
          <p className="text-xs text-muted tabular-nums">
            {t('library.countLabel', { count: formatNumber(visibleGuides.length) })}
          </p>
          {visibleGuides.map((guide) => {
            const isBookmarked = bookmarks.has(guide.id);
            return (
              <Card key={guide.id} className="flex items-start justify-between gap-3">
                <button
                  type="button"
                  onClick={() => setSelectedId(guide.id)}
                  className="flex-1 min-w-0 text-left space-y-1 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent rounded-lg"
                >
                  <div className="flex flex-wrap gap-1.5">
                    {guide.translation_status === 'draft' && (
                      <span className="text-[11px] px-2 py-0.5 rounded-full bg-accent-alt text-fg border border-line">
                        {t('library.translationDraft')}
                      </span>
                    )}
                  </div>
                  <p className="font-display text-xl text-fg break-words">{guide.title}</p>
                  <p className="text-xs text-muted break-words">{guide.summary}</p>
                </button>
                <button
                  type="button"
                  onClick={() => void toggleBookmark(guide.id)}
                  aria-label={t('library.bookmarkAria', { title: guide.title })}
                  aria-pressed={isBookmarked}
                  className="min-w-[44px] min-h-[44px] rounded-xl bg-raised border border-line flex items-center justify-center text-accent hover:border-accent cursor-pointer shrink-0"
                >
                  {isBookmarked ? (
                    <BookmarkCheck className="w-4 h-4" />
                  ) : (
                    <Bookmark className="w-4 h-4 text-muted" />
                  )}
                </button>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
