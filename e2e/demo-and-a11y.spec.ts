import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const THEMES = ['nocturne', 'vellum', 'verdigris', 'ember'] as const;

test.describe('#demo isolation, live 6 models, and 4-theme accessibility', () => {
  test('#demo makes zero Supabase requests, writes zero localStorage/IndexedDB keys, and runs all 6 models', async ({
    page,
  }) => {
    const supabaseRequests: string[] = [];
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    const externalRequests: string[] = [];
    page.on('request', (req) => {
      const url = req.url();
      if (url.includes('supabase.co') || url.includes('supabase.in')) {
        supabaseRequests.push(url);
      }
      if (url.includes('youtube-nocookie.com') || url.includes('youtube.com')) {
        externalRequests.push(url);
      }
    });
    page.on('pageerror', (err) => {
      pageErrors.push(err.message);
    });
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });

    const t0 = Date.now();
    await page.goto('/#demo');
    await expect(page.getByText('Demo with invented data')).toBeVisible();

    // Open and close the + Quick Actions drawer (regression guard for Base UI error #27)
    await page.getByRole('button', { name: 'Open quick actions' }).click();
    await expect(page.getByRole('heading', { name: 'Quick actions' })).toBeVisible();
    await page.getByRole('button', { name: 'Close' }).click();
    await expect(page.getByRole('heading', { name: 'Quick actions' })).toBeHidden();

    // Open simulated Watch Together preview (no iframe/network) and test controls alongside Co-Play dock
    await page.getByRole('button', { name: 'Open Watch Together preview' }).click();
    await expect(page.getByText('Simulated Watch Together player')).toBeVisible();
    await page.getByRole('button', { name: 'Play', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
    await page.getByRole('tab', { name: 'Local File Sync' }).click();
    await expect(page.getByText('Choose video file')).toBeVisible();
    await page.getByRole('tab', { name: 'YouTube Sync' }).click();
    await page.getByRole('button', { name: 'Sync now' }).click();
    await expect(page.getByText('Simulated sync is aligned.')).toBeVisible();
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await expect(page.getByText('Simulated Watch Together player')).toBeHidden();

    // Open simulated Co-Play call dock, toggle controls, expand, minimize, and close
    await page.getByRole('button', { name: 'Open Co-Play call preview' }).click();
    await expect(page.getByRole('region', { name: /Co-Play call bar with Tariq/i })).toBeVisible();
    await page.getByRole('button', { name: 'Mute microphone' }).click();
    await expect(page.getByRole('button', { name: 'Unmute microphone' })).toBeVisible();
    await page.getByRole('button', { name: 'Share screen' }).click();
    await expect(page.getByRole('button', { name: 'Stop sharing' })).toBeVisible();
    await page.getByRole('button', { name: 'Expand call view' }).first().click();
    await expect(page.getByRole('dialog', { name: /Call with Tariq/i })).toBeVisible();
    await page.getByRole('button', { name: 'Minimize to Co-Play bar' }).click();
    await expect(page.getByRole('region', { name: /Co-Play call bar with Tariq/i })).toBeVisible();
    await page.getByRole('button', { name: 'Hang up' }).click();
    await expect(page.getByRole('region', { name: /Co-Play call bar with Tariq/i })).toBeHidden();

    // Home Pulse interaction + partner switch + reset
    await expect(page.getByText('Days of Us')).toBeVisible();
    await page.getByRole('button', { name: /Switch to/i }).click();
    await expect(page.getByText(/Viewing as Tariq/i)).toBeVisible();
    await page.getByRole('button', { name: 'Reset' }).click();
    await expect(page.getByText(/Viewing as Nadia/i)).toBeVisible();

    // Navigate to Insights and wait for all 6 live models
    await page.getByRole('tab', { name: 'Insights' }).click();
    await expect(page.getByText('All six models running live in browser')).toBeVisible();
    const interactiveMs = Date.now() - t0;
    console.log(`DEMO_INSIGHTS_INTERACTIVE_MS=${interactiveMs}`);
    expect(interactiveMs).toBeLessThan(60000);

    // Search tab BM25 in-memory check
    await page.getByRole('tab', { name: 'Search' }).click();
    await page.getByPlaceholder(/Search demo archive/i).fill('lighthouse');
    await expect(page.getByText('Quiet lighthouse walk')).toBeVisible();

    // Timeline and Calendar chart tabs
    await page.getByRole('tab', { name: 'Timeline' }).click();
    await expect(page.getByText('First tea by the lake')).toBeVisible();
    await page.getByRole('tab', { name: 'Calendar' }).click();
    await expect(page.getByText('Show as table')).toBeVisible();

    // Cards and Accord
    await page.getByRole('tab', { name: 'Cards' }).click();
    await page.getByRole('button', { name: 'Evening walk' }).click();
    await expect(page.getByText(/Matched\./i)).toBeVisible();

    // Verify strict isolation and zero runtime/CSP errors
    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
    expect(supabaseRequests).toEqual([]);
    expect(externalRequests).toEqual([]);
    const storageCheck = await page.evaluate(async () => {
      const lsKeys = Object.keys(window.localStorage);
      let dbs: string[] = [];
      if (typeof indexedDB !== 'undefined' && typeof indexedDB.databases === 'function') {
        dbs = (await indexedDB.databases()).map((d) => d.name ?? '');
      }
      return { lsKeys, dbs };
    });
    expect(storageCheck.lsKeys).toEqual([]);
    expect(storageCheck.dbs.filter((n) => n.startsWith('aeorbound_'))).toEqual([]);
  });

  for (const theme of THEMES) {
    test(`#demo passes axe accessibility checks in ${theme} theme`, async ({ page }) => {
      await page.goto('/#demo');
      await expect(page.getByText('Demo with invented data')).toBeVisible();
      await page.evaluate((themeName) => {
        document.documentElement.setAttribute('data-theme', themeName);
      }, theme);
      await page.waitForTimeout(120);

      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa'])
        .analyze();
      const seriousOrCritical = results.violations.filter(
        (v) => v.impact === 'serious' || v.impact === 'critical'
      );
      expect(
        seriousOrCritical.map((v) => `${v.id}: ${v.help}`),
        `Axe violations in ${theme}: ${JSON.stringify(seriousOrCritical.map((v) => v.id))}`
      ).toEqual([]);
    });
  }
});
