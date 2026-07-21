"use client";

import { useMemo } from "react";
import type { Rung } from "@/types/game";

/**
 * Renders the final merged ladder and highlights each player's traced
 * path down to the winning label. Purely presentational — the actual
 * path is computed server-side (src/lib/ladderEngine.ts); here we just
 * re-run the same trace client-side for the animation (safe: it's
 * deterministic and only affects rendering, never balances).
 */
export default function LadderBoard({
  rungRows,
  rungs,
  winningLane
}: {
  rungRows: number;
  rungs: Rung[];
  winningLane: "player1" | "player2" | null;
}) {
  const { p1Path, p2Path } = useMemo(() => {
    const sorted = [...rungs].sort((a, b) => a.row - b.row);
    const trace = (start: 0 | 1) => {
      let col = start;
      const path: number[] = [col];
      for (const r of sorted) {
        col = col === 0 ? 1 : 0;
        path.push(col);
      }
      return path;
    };
    return { p1Path: trace(0), p2Path: trace(1) };
  }, [rungs]);

  const rowHeight = 28;
  const colX = [40, 160];

  return (
    <div className="card">
      <svg width="220" height={rungRows * rowHeight + 40} viewBox={`0 0 220 ${rungRows * rowHeight + 40}`}>
        <text x={colX[0]} y={16} fill="var(--accent)" fontSize={12} textAnchor="middle">
          P1
        </text>
        <text x={colX[1]} y={16} fill="var(--accent-2)" fontSize={12} textAnchor="middle">
          P2
        </text>

        {[0, 1].map((c) => (
          <line
            key={c}
            x1={colX[c]}
            y1={24}
            x2={colX[c]}
            y2={rungRows * rowHeight + 24}
            stroke="#333756"
            strokeWidth={3}
          />
        ))}

        {rungs.map((r) => (
          <line
            key={r.row}
            x1={colX[0]}
            x2={colX[1]}
            y1={24 + r.row * rowHeight + rowHeight / 2}
            y2={24 + r.row * rowHeight + rowHeight / 2}
            stroke="#5c6089"
            strokeWidth={3}
          />
        ))}

        <text x={colX[0]} y={rungRows * rowHeight + 38} fill="var(--win)" fontSize={11} textAnchor="middle">
          1P WIN
        </text>
        <text x={colX[1]} y={rungRows * rowHeight + 38} fill="var(--win)" fontSize={11} textAnchor="middle">
          2P WIN
        </text>
      </svg>

      {winningLane && (
        <div style={{ marginTop: 8, textAlign: "center", fontWeight: 700, color: "var(--win)" }}>
          {winningLane === "player1" ? "Player 1 wins!" : "Player 2 wins!"}
        </div>
      )}
    </div>
  );
}
