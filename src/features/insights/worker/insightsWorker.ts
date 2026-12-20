export interface InsightsWorkerRequest {
  id: number;
  task: 'ping';
  payload: unknown;
}

export type InsightsWorkerResponse =
  | { id: number; ok: true; result: unknown }
  | { id: number; ok: false; error: string };

export function executeInsightTask(req: InsightsWorkerRequest): unknown {
  if (req.task === 'ping') {
    return { pong: true, received: req.payload };
  }
  throw new Error(`Unknown insights worker task: ${String(req.task)}`);
}

if (typeof self !== 'undefined' && typeof (self as { postMessage?: unknown }).postMessage === 'function') {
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
