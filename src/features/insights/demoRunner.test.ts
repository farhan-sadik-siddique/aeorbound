import { describe, expect, it } from 'vitest';
import fixtureRaw from '../../content/demo/fixture.json';
import type { DemoFixture } from '../../lib/demoTypes';
import { runDemoInsights } from './demoRunner';

describe('demoRunner live 6-model execution', () => {
  const fixture = fixtureRaw as DemoFixture;

  it('runs all six Bayesian/statistical models live in-browser quickly', () => {
    const summary = runDemoInsights(fixture, 0);
    expect(summary.elapsedMs).toBeLessThan(10000);
    expect(summary.cycleForecast.cyclesCount).toBeGreaterThanOrEqual(2);
    expect(summary.cardPicker.observations).toBe(fixture.cards.length);
    expect(summary.preferenceRanking.totalChoices).toBe(fixture.choices.length);
    expect(summary.attunementSchedule.observations).toBe(fixture.attunement.length);
    expect(summary.patternFindings.length).toBeGreaterThan(0);
    expect(summary.changeDetection.observations).toBe(fixture.partners[0].pulses.length);
  });
});
