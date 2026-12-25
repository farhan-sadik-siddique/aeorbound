import { describe, expect, it } from 'vitest';
import {
  canAutoReloadForUpdate,
  isActiveElementEditable,
  isModelOrWasmAsset,
  isSupabaseOrApiUrl,
  shouldAllowServiceWorkerCache,
} from './cachePolicy';
import { isPublicModelCacheName, labelForModelUrl } from './modelCache';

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
});
