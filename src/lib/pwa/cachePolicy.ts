/**
 * Pure cache-boundary and update-prompt guardrail helpers for the Stage 2.8.2
 * offline shell. The service worker caches strictly static app-shell assets and
 * never stores Supabase API responses, auth tokens, or private user data.
 */

const BLOCKED_PATH_PREFIXES = [
  '/rest/',
  '/auth/',
  '/storage/',
  '/realtime/',
  '/functions/',
  '/api/',
] as const;

export function isSupabaseOrApiUrl(rawUrl: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl, 'https://app.invalid');
  } catch {
    return true;
  }

  const host = parsed.hostname.toLowerCase();
  if (host.endsWith('.supabase.co') || host.endsWith('.supabase.in')) {
    return true;
  }
  return BLOCKED_PATH_PREFIXES.some((prefix) => parsed.pathname.startsWith(prefix));
}

export function isModelOrWasmAsset(rawUrl: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl, 'https://app.invalid');
  } catch {
    return false;
  }

  const path = parsed.pathname.toLowerCase();
  const host = parsed.hostname.toLowerCase();
  if (path.endsWith('.wasm') || path.endsWith('.onnx') || path.endsWith('.safetensors')) {
    return true;
  }
  if (
    host.includes('huggingface.co') ||
    host.includes('hf.co') ||
    host.includes('cdn-lfs')
  ) {
    return true;
  }
  return false;
}

export function shouldAllowServiceWorkerCache(rawUrl: string, sameOrigin: boolean): boolean {
  if (!sameOrigin) return false;
  if (isSupabaseOrApiUrl(rawUrl)) return false;
  if (isModelOrWasmAsset(rawUrl)) return false;
  return true;
}

export interface UpdateGuardState {
  updateReady: boolean;
  isTyping: boolean;
  hasUnsavedDraft: boolean;
}

/**
 * Ensures the app never auto-reloads for a new service worker while the user
 * is actively typing in an input/textarea/contenteditable or holding unsaved text.
 */
export function canAutoReloadForUpdate(state: UpdateGuardState): boolean {
  if (!state.updateReady) return false;
  if (state.isTyping) return false;
  if (state.hasUnsavedDraft) return false;
  return true;
}

export function isActiveElementEditable(el: Element | null | undefined): boolean {
  if (!el) return false;
  const tag = el.tagName?.toUpperCase();
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return (el as HTMLElement).isContentEditable === true;
}
