import {
  runPatternFindings,
  type HypothesisDatasetInput,
} from '../models/patternFindings';

export type InsightsWorkerRequest =
  | { id: number; task: 'ping'; payload: unknown }
  | {
      id: number;
      task: 'pattern_findings';
      payload: {
        datasets: Record<string, HypothesisDatasetInput>;
        seed?: number;
        permutations?: number;
        bootstrapResamples?: number;
      };
    };

export type InsightsWorkerResponse =
  | { id: number; ok: true; result: unknown }
  | { id: number; ok: false; error: string };

export function executeInsightTask(req: InsightsWorkerRequest): unknown {
  if (req.task === 'ping') {
    return { pong: true, received: req.payload };
  }
  if (req.task === 'pattern_findings') {
    return runPatternFindings(req.payload.datasets, {
      seed: req.payload.seed,
      permutations: req.payload.permutations,
      bootstrapResamples: req.payload.bootstrapResamples,
    });
  }
  throw new Error('Unknown insights worker task.');
}

if (
  typeof self !== 'undefined' &&
  typeof (self as { postMessage?: unknown }).postMessage === 'function'
) {
  self.onmessage = (event: MessageEvent<InsightsWorkerRequest>) => {
    const req = event.data;
    try {
      const result = executeInsightTask(req);
      const reply: InsightsWorkerResponse = { id: req.id, ok: true, result };
      self.postMessage(reply);
    } catch (err) {
      const reply: InsightsWorkerResponse = {
        id: req.id,
        ok: false,
        error: err instanceof Error ? err.message : 'Worker error',
      };
      self.postMessage(reply);
    }
  };
}
