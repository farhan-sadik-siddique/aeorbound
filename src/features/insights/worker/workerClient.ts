import {
  executeInsightTask,
  type InsightsWorkerRequest,
  type InsightsWorkerResponse,
} from './insightsWorker';

let nextRequestId = 1;

/**
 * Runs an Insights job inside a Web Worker when supported and requested,
 * falling back cleanly to main-thread execution for small jobs or non-browser tests.
 */
export function runInsightJob<TResult>(
  task: InsightsWorkerRequest['task'],
  payload: unknown,
  options: { preferWorker?: boolean } = {}
): Promise<TResult> {
  const id = nextRequestId++;
  const req: InsightsWorkerRequest = { id, task, payload };

  if (!options.preferWorker || typeof Worker === 'undefined') {
    return Promise.resolve().then(() => executeInsightTask(req) as TResult);
  }

  return new Promise<TResult>((resolve, reject) => {
    let worker: Worker | null = null;
    try {
      worker = new Worker(new URL('./insightsWorker.ts', import.meta.url), {
        type: 'module',
      });
    } catch {
      try {
        resolve(executeInsightTask(req) as TResult);
      } catch (err) {
        reject(err);
      }
      return;
    }

    worker.onmessage = (event: MessageEvent<InsightsWorkerResponse>) => {
      const reply = event.data;
      if (reply.id !== id) return;
      worker?.terminate();
      if (reply.ok) {
        resolve(reply.result as TResult);
      } else {
        reject(new Error(reply.error));
      }
    };

    worker.onerror = (event) => {
      worker?.terminate();
      reject(new Error(event.message || 'Worker failed'));
    };

    worker.postMessage(req);
  });
}
