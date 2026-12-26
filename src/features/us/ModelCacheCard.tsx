import { useEffect, useState } from 'react';
import { HardDrive, RefreshCw, Trash2 } from 'lucide-react';
import { useI18n } from '../../i18n';
import {
  clearAllCachedModels,
  deleteCachedModelItem,
  listCachedModels,
  type CachedModelItem,
} from '../../lib/pwa/modelCache';

function formatBytes(bytes: number | null): string {
  if (bytes === null || !Number.isFinite(bytes)) return '';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function ModelCacheCard() {
  const { t } = useI18n();
  const [items, setItems] = useState<CachedModelItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  async function refresh() {
    setLoading(true);
    setStatusMsg(null);
    try {
      setItems(await listCachedModels());
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    void listCachedModels()
      .then((found) => {
        if (active) setItems(found);
      })
      .catch(() => {
        if (active) setItems([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleDeleteOne(item: CachedModelItem) {
    setBusyId(item.id);
    setStatusMsg(null);
    try {
      await deleteCachedModelItem(item);
      setItems((prev) => prev.filter((x) => x.id !== item.id));
      setStatusMsg(t('us.cacheDeleted'));
    } finally {
      setBusyId(null);
    }
  }

  async function handleClearAll() {
    setBusyId('all');
    setStatusMsg(null);
    try {
      await clearAllCachedModels();
      setItems([]);
      setStatusMsg(t('us.cacheCleared'));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="surface-card rounded-2xl p-4 space-y-2.5" aria-labelledby="model-cache-heading">
      <div className="flex items-start justify-between gap-2">
        <div className="space-y-1 min-w-0">
          <p
            id="model-cache-heading"
            className="text-xs text-accent flex items-center gap-1.5 font-medium"
          >
            <HardDrive className="w-3.5 h-3.5" /> {t('us.cacheTitle')}
          </p>
          <p className="text-xs text-muted">{t('us.cacheBody')}</p>
        </div>
        <button
          type="button"
          onClick={() => void refresh()}
          aria-label={t('us.cacheRefresh')}
          className="min-w-[44px] min-h-[44px] rounded-xl bg-raised border border-line flex items-center justify-center text-muted hover:text-fg hover:border-accent cursor-pointer shrink-0"
        >
          <RefreshCw className="w-4 h-4" />
        </button>
      </div>

      {loading ? (
        <p className="text-xs text-muted">{t('us.cacheLoading')}</p>
      ) : items.length === 0 ? (
        <p className="text-xs text-muted bg-page border border-line rounded-xl px-3 py-2">
          {t('us.cacheEmpty')}
        </p>
      ) : (
        <div className="space-y-2">
          {items.map((item) => (
            <div
              key={item.id}
              className="flex items-center justify-between gap-2 rounded-xl bg-page border border-line px-3 py-2"
            >
              <div className="min-w-0">
                <p className="text-xs text-fg break-words">{item.label}</p>
                {item.sizeBytes !== null && (
                  <p className="text-[11px] text-muted tabular-nums">
                    {formatBytes(item.sizeBytes)}
                  </p>
                )}
              </div>
              <button
                type="button"
                disabled={busyId !== null}
                onClick={() => void handleDeleteOne(item)}
                aria-label={t('us.cacheDeleteAria', { label: item.label })}
                className="min-w-[44px] min-h-[44px] rounded-xl bg-raised border border-line flex items-center justify-center text-muted hover:text-fg hover:border-accent cursor-pointer shrink-0 disabled:opacity-50"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
          <button
            type="button"
            disabled={busyId !== null}
            onClick={() => void handleClearAll()}
            className="w-full min-h-[44px] btn-secondary rounded-xl py-2 text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            {t('us.cacheClearAll')}
          </button>
        </div>
      )}

      {statusMsg && (
        <p role="status" className="text-xs text-accent">
          {statusMsg}
        </p>
      )}
    </section>
  );
}
