import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  canAutoReloadForUpdate,
  isActiveElementEditable,
  isModelOrWasmAsset,
  isSupabaseOrApiUrl,
  shouldAllowServiceWorkerCache,
} from './cachePolicy';
import { isPublicModelCacheName, labelForModelUrl } from './modelCache';

const ROOT = path.resolve(__dirname, '../../..');

describe('PWA static-only cache policy and update guardrails', () => {
  it('blocks all Supabase hosts and API/auth/storage/realtime/functions routes from SW cache', () => {
    expect(isSupabaseOrApiUrl('https://orcmsdagndwzsyiggkrf.supabase.co/rest/v1/profiles')).toBe(
      true
    );
    expect(isSupabaseOrApiUrl('https://xivlscsidokiywezsdyw.supabase.co/auth/v1/token')).toBe(true);
    expect(isSupabaseOrApiUrl('https://example.com/storage/v1/object/sign/a')).toBe(true);
    expect(isSupabaseOrApiUrl('https://example.com/realtime/v1/websocket')).toBe(true);
    expect(isSupabaseOrApiUrl('https://example.com/functions/v1/push-dispatch')).toBe(true);
    expect(isSupabaseOrApiUrl('https://example.com/api/me')).toBe(true);

    expect(shouldAllowServiceWorkerCache('https://example.com/rest/v1/daily_answers', true)).toBe(
      false
    );
    expect(shouldAllowServiceWorkerCache('https://other.example/index.js', false)).toBe(false);
    expect(shouldAllowServiceWorkerCache('https://app.invalid/assets/index-abc.js', true)).toBe(
      true
    );
  });

  it('excludes wasm binaries and Hugging Face model weights from SW precache/runtime cache', () => {
    expect(isModelOrWasmAsset('/assets/ort-wasm-simd-threaded.asyncify-123.wasm')).toBe(true);
    expect(isModelOrWasmAsset('https://huggingface.co/Xenova/multilingual-e5-small/resolve/main/model.onnx')).toBe(
      true
    );
    expect(isModelOrWasmAsset('/assets/index-123.css')).toBe(false);
    expect(
      shouldAllowServiceWorkerCache('/assets/ort-wasm-simd-threaded.asyncify-123.wasm', true)
    ).toBe(false);
  });

  it('never permits auto-reload when user is typing or holding unsaved draft text', () => {
    expect(canAutoReloadForUpdate({ updateReady: false, isTyping: false, hasUnsavedDraft: false })).toBe(
      false
    );
    expect(canAutoReloadForUpdate({ updateReady: true, isTyping: true, hasUnsavedDraft: false })).toBe(
      false
    );
    expect(canAutoReloadForUpdate({ updateReady: true, isTyping: false, hasUnsavedDraft: true })).toBe(
      false
    );
    expect(canAutoReloadForUpdate({ updateReady: true, isTyping: false, hasUnsavedDraft: false })).toBe(
      true
    );

    expect(isActiveElementEditable({ tagName: 'INPUT' } as Element)).toBe(true);
    expect(isActiveElementEditable({ tagName: 'TEXTAREA' } as Element)).toBe(true);
    expect(isActiveElementEditable({ tagName: 'DIV', isContentEditable: true } as unknown as Element)).toBe(
      true
    );
    expect(isActiveElementEditable({ tagName: 'BUTTON' } as Element)).toBe(false);
  });

  it('labels and scopes only public model Cache Storage buckets', () => {
    expect(isPublicModelCacheName('transformers-cache')).toBe(true);
    expect(isPublicModelCacheName('workbox-precache-v2')).toBe(false);
    expect(isPublicModelCacheName('supabase-auth')).toBe(false);
    expect(labelForModelUrl('https://huggingface.co/x/multilingual-e5-small/model.onnx')).toContain(
      'multilingual-e5-small'
    );
  });

  it('configures Workbox globIgnores to skip heavy lazy chunks and keeps them out of dist/sw.js', () => {
    const viteCfg = fs.readFileSync(path.join(ROOT, 'vite.config.ts'), 'utf8');
    expect(viteCfg).toContain("'**/chunk-drawer-*.js'");
    expect(viteCfg).toContain("'**/chunk-cmdk-*.js'");
    expect(viteCfg).toContain("'**/chunk-lightbox-*.js'");
    expect(viteCfg).toContain("'**/chunk-chess-*.js'");
    expect(viteCfg).toContain("'**/chunk-chess-*.css'");
    expect(viteCfg).toContain("'**/CallOverlay-*.js'");
    expect(viteCfg).toContain("'**/webrtcSession-*.js'");
    expect(viteCfg).toContain("'**/WatchTogetherView-*.js'");
    expect(viteCfg).toContain("'**/chunk-ml-*.js'");
    expect(viteCfg).toContain("'**/chunk-games-fx-*.js'");

    const swPath = path.join(ROOT, 'dist/sw.js');
    if (fs.existsSync(swPath)) {
      const sw = fs.readFileSync(swPath, 'utf8');
      expect(sw).not.toContain('chunk-drawer-');
      expect(sw).not.toContain('chunk-cmdk-');
      expect(sw).not.toContain('chunk-lightbox-');
      expect(sw).not.toContain('chunk-chess-');
      expect(sw).not.toContain('CallOverlay-');
      expect(sw).not.toContain('webrtcSession-');
      expect(sw).not.toContain('WatchTogetherView-');
      expect(sw).not.toContain('chunk-ml-');
      expect(sw).not.toContain('chunk-games-fx-');
      expect(sw).toContain('vendor-supabase-');
    }

    const assetsDir = path.join(ROOT, 'dist/assets');
    if (fs.existsSync(assetsDir)) {
      for (const file of fs.readdirSync(assetsDir)) {
        if (/^(vendor-react|index)-.*\.js$/.test(file)) {
          const code = fs.readFileSync(path.join(assetsDir, file), 'utf8');
          expect(code, `${file} must not absorb @base-ui/react`).not.toMatch(
            /swipe-movement|drawer-swipe|base-ui/
          );
          expect(code, `${file} must not absorb cmdk`).not.toMatch(/cmdk-item|cmdk-group/);
          expect(code, `${file} must not absorb yet-another-react-lightbox`).not.toMatch(
            /yarl__|yet-another-react-lightbox/
          );
          expect(code, `${file} must not absorb react-chessboard or chess.js`).not.toMatch(
            /react-chessboard|rnbqkbnr\/pppppppp/
          );
          expect(code, `${file} must not absorb WebRtcCallSession`).not.toMatch(
            /RTCPeerConnection|setRemoteDescription|flushPendingIceCandidates/
          );
          expect(code, `${file} must not absorb WatchTogetherView`).not.toMatch(
            /enablejsapi=1|watch_state_snapshot|setPlaybackRate/
          );
        }
      }
    }
  });
});
