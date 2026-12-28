import { describe, expect, it } from 'vitest';
import {
  buildCorsHeaders,
  handleCorsPreflight,
  isAllowedOrigin,
} from '../../supabase/functions/_shared/cors.ts';

describe('Edge Function shared CORS helper', () => {
  it('allows production, Vercel preview, localhost, and extra configured origins', () => {
    const allowed = [
      'https://aeorbound.vercel.app',
      'https://aeorbound-git-v3-dev-team.vercel.app',
      'https://aeorbound-abc123.vercel.app',
      'http://localhost:5173',
      'http://localhost:4173',
      'http://127.0.0.1:5173',
    ];

    for (const origin of allowed) {
      expect(isAllowedOrigin(origin), origin).toBe(true);
      const headers = buildCorsHeaders(origin);
      expect(headers['Access-Control-Allow-Origin']).toBe(origin);
      expect(headers['Access-Control-Allow-Methods']).toBe('POST, OPTIONS');
      expect(headers['Access-Control-Allow-Headers']).toBe(
        'authorization, x-client-info, apikey, content-type'
      );
      expect(headers['Access-Control-Max-Age']).toBe('86400');
      expect(headers.Vary).toBe('Origin');
    }

    const extra = ' https://custom.example.com , , https://staging.example.org ';
    expect(isAllowedOrigin('https://custom.example.com', extra)).toBe(true);
    expect(buildCorsHeaders('https://staging.example.org', extra)['Access-Control-Allow-Origin']).toBe(
      'https://staging.example.org'
    );
  });

  it('rejects untrusted origins without setting Access-Control-Allow-Origin', () => {
    const rejected = [
      null,
      '',
      'https://evil.example.com',
      'http://aeorbound.vercel.app',
      'https://aeorbound.vercel.app.evil.com',
      'https://evil-aeorbound.vercel.app',
      'https://aeorbound_bad.vercel.app',
      'https://AEORBOUND.vercel.app',
    ];

    for (const origin of rejected) {
      expect(isAllowedOrigin(origin), String(origin)).toBe(false);
      const headers = buildCorsHeaders(origin);
      expect(headers['Access-Control-Allow-Origin']).toBeUndefined();
      expect(headers['Access-Control-Allow-Methods']).toBe('POST, OPTIONS');
      expect(headers['Access-Control-Allow-Headers']).toBe(
        'authorization, x-client-info, apikey, content-type'
      );
      expect(headers['Access-Control-Max-Age']).toBe('86400');
      expect(headers.Vary).toBe('Origin');
    }
  });

  it('returns 204 empty response with CORS headers on OPTIONS and null for other methods', async () => {
    const optionsReq = new Request('https://example.supabase.co/functions/v1/turn-credentials', {
      method: 'OPTIONS',
      headers: { Origin: 'https://aeorbound.vercel.app' },
    });
    const preflight = handleCorsPreflight(optionsReq);
    expect(preflight).not.toBeNull();
    expect(preflight?.status).toBe(204);
    expect(await preflight?.text()).toBe('');
    expect(preflight?.headers.get('Access-Control-Allow-Origin')).toBe(
      'https://aeorbound.vercel.app'
    );
    expect(preflight?.headers.get('Access-Control-Allow-Methods')).toBe('POST, OPTIONS');
    expect(preflight?.headers.get('Access-Control-Allow-Headers')).toBe(
      'authorization, x-client-info, apikey, content-type'
    );
    expect(preflight?.headers.get('Access-Control-Max-Age')).toBe('86400');
    expect(preflight?.headers.get('Vary')).toBe('Origin');

    const untrustedPreflight = handleCorsPreflight(
      new Request('https://example.supabase.co/functions/v1/turn-credentials', {
        method: 'OPTIONS',
        headers: { Origin: 'https://evil.example.com' },
      })
    );
    expect(untrustedPreflight?.status).toBe(204);
    expect(untrustedPreflight?.headers.get('Access-Control-Allow-Origin')).toBeNull();

    const extraPreflight = handleCorsPreflight(
      new Request('https://example.supabase.co/functions/v1/turn-credentials', {
        method: 'OPTIONS',
        headers: { Origin: 'https://app.example.com' },
      }),
      'https://app.example.com'
    );
    expect(extraPreflight?.status).toBe(204);
    expect(extraPreflight?.headers.get('Access-Control-Allow-Origin')).toBe(
      'https://app.example.com'
    );

    const postReq = new Request('https://example.supabase.co/functions/v1/turn-credentials', {
      method: 'POST',
    });
    expect(handleCorsPreflight(postReq)).toBeNull();
  });
});
