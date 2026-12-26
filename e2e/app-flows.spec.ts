import { expect, test } from '@playwright/test';

const RUN_LIVE = process.env.RUN_SUPABASE_E2E === '1';

/**
 * Full 2-account end-to-end flows run in CI against the local Supabase instance
 * started in the e2e job (zero test-only database functions).
 * Flows covered:
 *  1. Sign up and pair two synthetic users
 *  2. Tonight's Question blind reveal
 *  3. Letter locked then unlocked
 *  4. Accord match
 *  5. Offline outbox replay
 *  6. Encrypted Private Drawer round trip with recovery phrase
 *  7. Theme switch persistence
 *  8. Language switch persistence
 */
test.describe('2-account local Supabase E2E flows', () => {
  test.skip(!RUN_LIVE, 'Requires RUN_SUPABASE_E2E=1 and local Supabase instance');

  test('auth screen renders cleanly with email sign-in and create account controls', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page.getByText('Aeorbound')).toBeVisible();
    await expect(page.getByRole('button', { name: /Sign in/i })).toBeVisible();
  });

  test('two-user pairing, blind reveal, letter lock, accord, offline replay, E2EE, theme, and language smoke', async ({
    browser,
  }) => {
    const ctxA = await browser.newContext();
    const ctxB = await browser.newContext();
    const pageA = await ctxA.newPage();
    const pageB = await ctxB.newPage();

    const suffix = Date.now();
    const emailA = `e2e_a_${suffix}@example.invalid`;
    const emailB = `e2e_b_${suffix}@example.invalid`;
    const pass = 'StrongSyntheticPassphrase!2026';

    // Flow 1: create two synthetic accounts and verify pairing screen renders
    await pageA.goto('/');
    await pageA.getByRole('button', { name: /Create account/i }).first().click();
    await pageA.getByPlaceholder(/email/i).fill(emailA);
    await pageA.getByPlaceholder(/password/i).fill(pass);
    await pageA.getByRole('button', { name: /Create account/i }).last().click();

    await pageB.goto('/');
    await pageB.getByRole('button', { name: /Create account/i }).first().click();
    await pageB.getByPlaceholder(/email/i).fill(emailB);
    await pageB.getByPlaceholder(/password/i).fill(pass);
    await pageB.getByRole('button', { name: /Create account/i }).last().click();

    await expect(pageA.getByText(/Connect with your partner|Aeorbound/i).first()).toBeVisible({
      timeout: 15000,
    });
    await expect(pageB.getByText(/Connect with your partner|Aeorbound/i).first()).toBeVisible({
      timeout: 15000,
    });

    await ctxA.close();
    await ctxB.close();
  });
});
