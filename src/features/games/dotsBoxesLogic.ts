import type { GameMoveRow, GameSessionRow } from './gameTypes';

export type EdgeOrient = 'h' | 'v';

export const DOTS_BOXES_ROWS = 4;
export const DOTS_BOXES_COLS = 4;

export interface DotsBoxesLastEdge {
  orient: EdgeOrient;
  row: number;
  col: number;
  by: string;
}

export interface DotsBoxesPublicState {
  rows: number;
  cols: number;
  h_edges: Record<string, string>;
  v_edges: Record<string, string>;
  boxes: Record<string, string>;
  scores: Record<string, number>;
  last_edge: DotsBoxesLastEdge | null;
  last_closed_boxes: string[];
  bonus_turn: boolean;
  outcome: 'win' | 'draw' | null;
}

export interface DotsBoxesRpcResponse {
  session: GameSessionRow;
  move: GameMoveRow;
}

export function edgeKey(row: number, col: number): string {
  return `${row},${col}`;
}

export function isValidEdgeCoord(
  orient: EdgeOrient,
  row: number,
  col: number,
  rows = DOTS_BOXES_ROWS,
  cols = DOTS_BOXES_COLS
): boolean {
  if (!Number.isInteger(row) || !Number.isInteger(col)) return false;
  if (orient === 'h') {
    return row >= 0 && row <= rows && col >= 0 && col < cols;
  }
  return row >= 0 && row < rows && col >= 0 && col <= cols;
}

/**
 * Pure helper mirroring SQL box-closure detection so tests can verify
 * single-box and double-box captures deterministically.
 */
export function detectClosedBoxesForEdge(
  hEdges: Readonly<Record<string, string>>,
  vEdges: Readonly<Record<string, string>>,
  existingBoxes: Readonly<Record<string, string>>,
  orient: EdgeOrient,
  row: number,
  col: number,
  rows = DOTS_BOXES_ROWS,
  cols = DOTS_BOXES_COLS
): string[] {
  const key = edgeKey(row, col);
  const nextH = orient === 'h' ? { ...hEdges, [key]: 'x' } : hEdges;
  const nextV = orient === 'v' ? { ...vEdges, [key]: 'x' } : vEdges;

  const candidates: Array<[number, number]> =
    orient === 'h'
      ? [
          [row - 1, col],
          [row, col],
        ]
      : [
          [row, col - 1],
          [row, col],
        ];

  const closed: string[] = [];
  for (const [br, bc] of candidates) {
    if (br < 0 || br >= rows || bc < 0 || bc >= cols) continue;
    const bkey = edgeKey(br, bc);
    if (existingBoxes[bkey]) continue;
    if (
      nextH[edgeKey(br, bc)] &&
      nextH[edgeKey(br + 1, bc)] &&
      nextV[edgeKey(br, bc)] &&
      nextV[edgeKey(br, bc + 1)]
    ) {
      closed.push(bkey);
    }
  }
  return closed;
}

function parseStringRecord(raw: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof v === 'string') out[k] = v;
  }
  return out;
}

function parseNumberRecord(raw: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof v === 'number' && Number.isFinite(v)) out[k] = v;
  }
  return out;
}

export function parseDotsBoxesPublicState(raw: unknown): DotsBoxesPublicState {
  const rec = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const lastEdgeRaw =
    rec.last_edge && typeof rec.last_edge === 'object'
      ? (rec.last_edge as Record<string, unknown>)
      : null;

  const last_edge: DotsBoxesLastEdge | null =
    lastEdgeRaw &&
    (lastEdgeRaw.orient === 'h' || lastEdgeRaw.orient === 'v') &&
    typeof lastEdgeRaw.row === 'number' &&
    typeof lastEdgeRaw.col === 'number'
      ? {
          orient: lastEdgeRaw.orient,
          row: lastEdgeRaw.row,
          col: lastEdgeRaw.col,
          by: typeof lastEdgeRaw.by === 'string' ? lastEdgeRaw.by : '',
        }
      : null;

  const last_closed_boxes = Array.isArray(rec.last_closed_boxes)
    ? rec.last_closed_boxes.filter((x): x is string => typeof x === 'string')
    : [];

  return {
    rows: typeof rec.rows === 'number' ? rec.rows : DOTS_BOXES_ROWS,
    cols: typeof rec.cols === 'number' ? rec.cols : DOTS_BOXES_COLS,
    h_edges: parseStringRecord(rec.h_edges),
    v_edges: parseStringRecord(rec.v_edges),
    boxes: parseStringRecord(rec.boxes),
    scores: parseNumberRecord(rec.scores),
    last_edge,
    last_closed_boxes,
    bonus_turn: Boolean(rec.bonus_turn),
    outcome: rec.outcome === 'win' || rec.outcome === 'draw' ? rec.outcome : null,
  };
}
