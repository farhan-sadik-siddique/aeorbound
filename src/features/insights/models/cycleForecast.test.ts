import { describe, expect, it } from 'vitest';
import parity from '../../../../shared/parity/cycle_forecast.json';
import { CYCLE_FORECAST_DISCLAIMER, fitCycleForecast } from './cycleForecast';

describe('cycleForecast parity with Python grid and NumPyro references', () => {
  it('matches Python grid posterior tightly across all golden cases', () => {
    for (const c of parity.cases) {
      const out = fitCycleForecast(c.lengths, '2026-12-01');
      expect(Math.abs(out.medianDays - c.grid.median_days)).toBeLessThanOrEqual(
        parity.grid_tolerance
      );
      expect(Math.abs(out.low80Days - c.grid.low_80_days)).toBeLessThanOrEqual(
        parity.grid_tolerance
      );
      expect(Math.abs(out.high80Days - c.grid.high_80_days)).toBeLessThanOrEqual(
        parity.grid_tolerance
      );
      expect(Math.abs(out.posteriorMeanMu - c.grid.posterior_mean_mu)).toBeLessThanOrEqual(0.05);
      expect(Math.abs(out.posteriorMeanSigma - c.grid.posterior_mean_sigma)).toBeLessThanOrEqual(
        0.05
      );
    }
  });

  it('agrees with NumPyro MCMC reference within measured tolerance', () => {
    const tol = parity.measured_grid_vs_numpyro.numpyro_tolerance_days;
    for (const c of parity.cases) {
      const out = fitCycleForecast(c.lengths);
      expect(Math.abs(out.medianDays - c.numpyro.median_days)).toBeLessThanOrEqual(tol);
    }
  });

  it('formats required caveat text cleanly and gates enoughData at threshold', () => {
    expect(CYCLE_FORECAST_DISCLAIMER).toBe(
      'This is an estimate. It is not contraception, fertility advice or a diagnosis.'
    );
    expect(fitCycleForecast([28, 29]).enoughData).toBe(false);
    expect(fitCycleForecast([28, 29, 27], '2026-12-01').enoughData).toBe(true);
    expect(fitCycleForecast([28, 29, 27], '2026-12-01').nextStartLowIso).toBeTruthy();
  });
});
