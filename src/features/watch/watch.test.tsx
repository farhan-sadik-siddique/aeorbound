import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../../i18n';
import { WatchTogetherView } from './WatchTogetherView';
import {
  INITIAL_WATCH_STATE,
  applyRemoteWatchEvent,
  formatWatchTime,
  isEchoSuppressed,
  projectTargetPosition,
  shouldAutoSeek,
} from './watchSync';
import {
  YOUTUBE_EMBED_ORIGIN,
  buildYouTubeEmbedUrl,
  parseYouTubeVideoId,
} from './youtubeParser';

describe('YouTube strict URL parser and embed builder', () => {
  it('extracts valid 11-character video IDs from supported YouTube formats', () => {
    const id = 'dQw4w9WgXcQ';
    expect(parseYouTubeVideoId(id)).toBe(id);
    expect(parseYouTubeVideoId(`https://www.youtube.com/watch?v=${id}&t=30`)).toBe(id);
    expect(parseYouTubeVideoId(`https://youtu.be/${id}?si=abc`)).toBe(id);
    expect(parseYouTubeVideoId(`https://www.youtube.com/shorts/${id}`)).toBe(id);
    expect(parseYouTubeVideoId(`https://youtube.com/live/${id}`)).toBe(id);
    expect(parseYouTubeVideoId(`https://www.youtube-nocookie.com/embed/${id}`)).toBe(id);
  });

  it('rejects javascript:, non-YouTube hosts, XSS payloads, and malformed IDs', () => {
    expect(parseYouTubeVideoId('')).toBeNull();
    expect(parseYouTubeVideoId('javascript:alert(1)')).toBeNull();
    expect(parseYouTubeVideoId('https://evil.example/watch?v=dQw4w9WgXcQ')).toBeNull();
    expect(parseYouTubeVideoId('https://www.youtube.com/watch?v=short')).toBeNull();
    expect(parseYouTubeVideoId('https://www.youtube.com/watch?v=dQw4w9WgXcQ<script>')).toBeNull();
    expect(parseYouTubeVideoId('ftp://youtu.be/dQw4w9WgXcQ')).toBeNull();
    expect(parseYouTubeVideoId('not-a-url')).toBeNull();
  });

  it('builds a strict privacy-enhanced youtube-nocookie embed URL only for valid IDs', () => {
    const url = buildYouTubeEmbedUrl('dQw4w9WgXcQ', 'https://aeorbound.vercel.app');
    expect(url).toBe(
      `${YOUTUBE_EMBED_ORIGIN}/embed/dQw4w9WgXcQ?enablejsapi=1&rel=0&playsinline=1&origin=https%3A%2F%2Faeorbound.vercel.app`
    );
    expect(buildYouTubeEmbedUrl('bad-id', 'https://aeorbound.vercel.app')).toBeNull();
    expect(buildYouTubeEmbedUrl('dQw4w9WgXcQ', 'javascript:alert(1)')).toBeNull();
  });
});

describe('Watch Together sync state machine', () => {
  it('projects target position when playing and holds steady when paused', () => {
    expect(
      projectTargetPosition(
        { state: 'playing', positionSec: 100, playbackRate: 1.5, sentAtMs: 10_000 },
        12_000
      )
    ).toBeCloseTo(103, 5);

    expect(
      projectTargetPosition(
        { state: 'paused', positionSec: 100, playbackRate: 2, sentAtMs: 10_000 },
        20_000
      )
    ).toBe(100);
  });

  it('only auto-seeks when drift exceeds 1.5 seconds and suppresses echo loops', () => {
    expect(shouldAutoSeek(100, 101.4)).toBe(false);
    expect(shouldAutoSeek(100, 101.5)).toBe(false);
    expect(shouldAutoSeek(100, 101.6)).toBe(true);
    expect(shouldAutoSeek(100, 98.0)).toBe(true);

    expect(isEchoSuppressed(10_000, 10_500)).toBe(true);
    expect(isEchoSuppressed(10_000, 11_000)).toBe(false);
  });

  it('ignores own senderId and stale seq numbers, and hydrates watch_state_snapshot cleanly', () => {
    const selfRes = applyRemoteWatchEvent(
      INITIAL_WATCH_STATE,
      'watch_play',
      {
        senderId: 'me',
        seq: 1,
        state: 'playing',
        positionSec: 40,
        playbackRate: 1,
        sentAtMs: 10_000,
        mode: 'youtube',
      },
      'me',
      0,
      10_500
    );
    expect(selfRes.ignored).toBe(true);

    const snapRes = applyRemoteWatchEvent(
      INITIAL_WATCH_STATE,
      'watch_state_snapshot',
      {
        senderId: 'partner',
        seq: 5,
        state: 'playing',
        positionSec: 60,
        playbackRate: 1.25,
        sentAtMs: 10_000,
        mode: 'youtube',
        videoId: 'dQw4w9WgXcQ',
      },
      'me',
      0,
      12_000
    );
    expect(snapRes.ignored).toBe(false);
    expect(snapRes.nextState.videoId).toBe('dQw4w9WgXcQ');
    expect(snapRes.nextState.playbackRate).toBe(1.25);
    expect(snapRes.command?.loadVideoId).toBe('dQw4w9WgXcQ');
    expect(snapRes.command?.play).toBe(true);
    expect(snapRes.command?.seekToSec).toBeCloseTo(62.5, 5);

    const staleRes = applyRemoteWatchEvent(
      snapRes.nextState,
      'watch_pause',
      {
        senderId: 'partner',
        seq: 4,
        state: 'paused',
        positionSec: 10,
        playbackRate: 1,
        sentAtMs: 12_500,
        mode: 'youtube',
      },
      'me',
      62.5,
      12_600
    );
    expect(staleRes.ignored).toBe(true);
    expect(formatWatchTime(3665)).toBe('1:01:05');
    expect(formatWatchTime(74)).toBe('1:14');
  });
});

describe('WatchTogetherView SSR rendering (EN + BN)', () => {
  it('renders simulated preview in English without iframe src', () => {
    const html = renderToStaticMarkup(
      <I18nProvider language="en" bengaliDigits={false}>
        <WatchTogetherView
          coupleId="demo"
          myUserId="u1"
          partnerName="Tariq"
          previewMode
          onBack={vi.fn()}
          onStartCall={vi.fn()}
        />
      </I18nProvider>
    );
    expect(html).toContain('Watch Together');
    expect(html).toContain('YouTube Sync');
    expect(html).toContain('Local File Sync');
    expect(html).toContain('Co-Play Call');
    expect(html).toContain('Simulated Watch Together player');
    expect(html).not.toContain('<iframe');
  });

  it('renders simulated preview in Bengali', () => {
    const html = renderToStaticMarkup(
      <I18nProvider language="bn" bengaliDigits={true}>
        <WatchTogetherView
          coupleId="demo"
          myUserId="u1"
          partnerName="তারিক"
          previewMode
          onBack={vi.fn()}
        />
      </I18nProvider>
    );
    expect(html).toContain('একসাথে দেখুন');
    expect(html).toContain('ইউটিউব সিঙ্ক');
    expect(html).toContain('স্থানীয় ফাইল সিঙ্ক');
    expect(html).toContain('এখন সিঙ্ক করুন');
  });

  it('guards private watch channel with subscribePrivateChannel and keeps private: true', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const src = fs.readFileSync(path.resolve(__dirname, 'useWatchChannel.ts'), 'utf8');
    expect(src).toContain('subscribePrivateChannel');
    expect(src).toContain('private: true');
    expect(src).toContain('isSubscribed()');
  });
});
