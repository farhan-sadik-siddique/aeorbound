import type { PieceRenderObject } from 'react-chessboard';

type PieceKind = 'K' | 'Q' | 'R' | 'B' | 'N' | 'P';

/**
 * Original minimalist geometric SVG chess pieces styled strictly with Nocturne
 * semantic CSS custom properties (zero raw hex/rgb literals, zero external art).
 */
function renderPiece(kind: PieceKind, isWhite: boolean, svgStyle?: React.CSSProperties) {
  const fill = isWhite ? 'var(--game-die-face)' : 'var(--game-p2-deep)';
  const stroke = isWhite ? 'var(--game-shadow)' : 'var(--game-highlight)';
  const detail = isWhite ? 'var(--game-shadow)' : 'var(--game-p2-glow)';

  return (
    <svg
      viewBox="0 0 48 48"
      className="w-full h-full select-none"
      style={svgStyle}
      aria-hidden="true"
    >
      <g fill={fill} stroke={stroke} strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round">
        {kind === 'K' && (
          <>
            <path d="M24 6v9M20 10h8" stroke={detail} strokeWidth="2.6" />
            <path d="M14 39h20l-2-15-8-8-8 8-2 15Z" />
            <rect x="11" y="39" width="26" height="4" rx="2" />
            <circle cx="24" cy="24" r="3" fill={detail} stroke="none" />
          </>
        )}
        {kind === 'Q' && (
          <>
            <circle cx="11" cy="14" r="2.4" fill={fill} />
            <circle cx="24" cy="10" r="2.4" fill={fill} />
            <circle cx="37" cy="14" r="2.4" fill={fill} />
            <path d="M13 39h22l3-22-9 7-5-11-5 11-9-7 3 22Z" />
            <rect x="11" y="39" width="26" height="4" rx="2" />
          </>
        )}
        {kind === 'R' && (
          <>
            <path d="M13 10h5v5h3.5v-5h5v5H30v-5h5v10l-3 3v16H16V23l-3-3V10Z" />
            <rect x="11" y="39" width="26" height="4" rx="2" />
          </>
        )}
        {kind === 'B' && (
          <>
            <circle cx="24" cy="10" r="2.8" />
            <path d="M24 13c-6 6-8 12-6 20h12c2-8 0-14-6-20Z" />
            <path d="M20 22l8 4" stroke={detail} strokeWidth="2" />
            <rect x="12" y="33" width="24" height="4" rx="2" />
            <rect x="11" y="39" width="26" height="4" rx="2" />
          </>
        )}
        {kind === 'N' && (
          <>
            <path d="M15 39h19l-1-13c0-8-5-14-12-16l-2 4-7 7 3 4 5-2-2 7-3 9Z" />
            <circle cx="21" cy="17" r="1.7" fill={detail} stroke="none" />
            <rect x="11" y="39" width="26" height="4" rx="2" />
          </>
        )}
        {kind === 'P' && (
          <>
            <circle cx="24" cy="16" r="6" />
            <path d="M17 39h14l-2-12a6 6 0 0 0-10 0l-2 12Z" />
            <rect x="12" y="39" width="24" height="4" rx="2" />
          </>
        )}
      </g>
    </svg>
  );
}

export const CUSTOM_CHESS_PIECES: PieceRenderObject = {
  wK: (p) => renderPiece('K', true, p?.svgStyle),
  wQ: (p) => renderPiece('Q', true, p?.svgStyle),
  wR: (p) => renderPiece('R', true, p?.svgStyle),
  wB: (p) => renderPiece('B', true, p?.svgStyle),
  wN: (p) => renderPiece('N', true, p?.svgStyle),
  wP: (p) => renderPiece('P', true, p?.svgStyle),
  bK: (p) => renderPiece('K', false, p?.svgStyle),
  bQ: (p) => renderPiece('Q', false, p?.svgStyle),
  bR: (p) => renderPiece('R', false, p?.svgStyle),
  bB: (p) => renderPiece('B', false, p?.svgStyle),
  bN: (p) => renderPiece('N', false, p?.svgStyle),
  bP: (p) => renderPiece('P', false, p?.svgStyle),
};
