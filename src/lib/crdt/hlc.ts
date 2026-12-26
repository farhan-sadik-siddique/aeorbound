/**
 * Hybrid Logical Clock (HLC) formatted as a lexicographically sortable string:
 *   <15-digit wallMs>:<5-digit counter>:<nodeId>
 *
 * Matches the PostgreSQL HLC regex and comparison order inside public.bucket_merge().
 */

export const HLC_MAX_SKEW_MS = 60_000;
export const HLC_WALL_DIGITS = 15;
export const HLC_COUNTER_DIGITS = 5;
export const HLC_PATTERN = /^[0-9]{15}:[0-9]{5}:[A-Za-z0-9_-]{1,64}$/;

export interface HlcParts {
  wallMs: number;
  counter: number;
  nodeId: string;
}

function sanitizeNodeId(nodeId: string): string {
  const cleaned = nodeId.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 64);
  return cleaned || 'node';
}

export function formatHlc(wallMs: number, counter: number, nodeId: string): string {
  const safeWall = Math.max(0, Math.min(999_999_999_999_999, Math.floor(wallMs)));
  const safeCounter = Math.max(0, Math.min(99_999, Math.floor(counter)));
  return `${String(safeWall).padStart(HLC_WALL_DIGITS, '0')}:${String(safeCounter).padStart(
    HLC_COUNTER_DIGITS,
    '0'
  )}:${sanitizeNodeId(nodeId)}`;
}

export function parseHlc(raw: string): HlcParts {
  const parts = raw.split(':');
  if (parts.length !== 3) {
    throw new Error(`Invalid HLC format: ${raw}`);
  }
  const wallMs = Number(parts[0]);
  const counter = Number(parts[1]);
  if (!Number.isFinite(wallMs) || !Number.isFinite(counter) || !parts[2]) {
    throw new Error(`Invalid HLC values: ${raw}`);
  }
  return { wallMs, counter, nodeId: parts[2] };
}

export function compareHlc(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

export function hlcTick(prev: string | null, nowMs: number, nodeId: string): string {
  const safeNow = Math.max(0, Math.floor(nowMs));
  if (!prev) {
    return formatHlc(safeNow, 0, nodeId);
  }
  const p = parseHlc(prev);
  const nextWall = Math.max(p.wallMs, safeNow);
  const nextCounter = nextWall === p.wallMs ? p.counter + 1 : 0;
  return formatHlc(nextWall, nextCounter, nodeId);
}

/**
 * Advances local HLC after observing a remote HLC, clamping remote wall time
 * against HLC_MAX_SKEW_MS so a badly skewed peer clock cannot poison LWW order.
 */
export function hlcReceive(
  local: string | null,
  remote: string,
  nowMs: number,
  nodeId: string,
  maxSkewMs = HLC_MAX_SKEW_MS
): string {
  const safeNow = Math.max(0, Math.floor(nowMs));
  const r = parseHlc(remote);
  const boundedRemoteWall = Math.min(r.wallMs, safeNow + maxSkewMs);

  if (!local) {
    if (boundedRemoteWall >= safeNow) {
      return formatHlc(boundedRemoteWall, r.counter + 1, nodeId);
    }
    return formatHlc(safeNow, 0, nodeId);
  }

  const l = parseHlc(local);
  const nextWall = Math.max(l.wallMs, boundedRemoteWall, safeNow);
  let nextCounter = 0;

  if (nextWall === l.wallMs && nextWall === boundedRemoteWall) {
    nextCounter = Math.max(l.counter, r.counter) + 1;
  } else if (nextWall === l.wallMs) {
    nextCounter = l.counter + 1;
  } else if (nextWall === boundedRemoteWall) {
    nextCounter = r.counter + 1;
  }

  return formatHlc(nextWall, nextCounter, nodeId);
}
