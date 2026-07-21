"use client";

import { useEffect, useMemo, useState } from "react";
import type { Rung } from "@/types/game";

/**
 * Drawing-phase UI: the player sees the 3 random seed rungs already on
 * the board and can click empty rows to add their own, up to `budget`.
 * They cannot see the opponent's picks — both submit blind, and the
 * server merges the two ladders once both are in (or time runs out).
 */
export default function LadderEditor({
  rungRows,
  seedRungs,
  budget,
  deadline,
  onSubmit
}: {
  rungRows: number;
  seedRungs: Rung[];
  budget: number;
  deadline: string | null;
  onSubmit: (rows: number[]) => void;
}) {
  const [chosen, setChosen] = useState<number[]>([]);
  const [submitted, setSubmitted] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);

  const seedRows = useMemo(() => new Set(seedRungs.map((r) => r.row)), [seedRungs]);

  useEffect(() => {
    if (!deadline) return;
    const tick = () => {
      const remaining = Math.max(0, Math.floor((new Date(deadline).getTime() - Date.now()) / 1000));
      setSecondsLeft(remaining);
      if (remaining === 0 && !submitted) {
        setSubmitted(true);
        onSubmit(chosen);
      }
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [deadline, submitted, chosen, onSubmit]);

  function toggleRow(row: number) {
    if (submitted || seedRows.has(row)) return;
    setChosen((prev) => {
      if (prev.includes(row)) return prev.filter((r) => r !== row);
      if (prev.length >= budget) return prev;
      return [...prev, row];
    });
  }

  function handleSubmit() {
    setSubmitted(true);
    onSubmit(chosen);
  }

  return (
    <div className="card">
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
        <div>Draw up to {budget} rungs ({chosen.length}/{budget})</div>
        {secondsLeft !== null && <div style={{ color: secondsLeft <= 10 ? "var(--lose)" : "var(--muted)" }}>{secondsLeft}s</div>}
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        {Array.from({ length: rungRows }, (_, row) => {
          const isSeed = seedRows.has(row);
          const isChosen = chosen.includes(row);
          return (
            <button
              key={row}
              disabled={submitted || isSeed}
              onClick={() => toggleRow(row)}
              style={{
                padding: "6px 10px",
                borderRadius: 8,
                border: "1px solid #333756",
                background: isSeed ? "#3a2a4a" : isChosen ? "var(--accent)" : "transparent",
                color: isSeed || isChosen ? "#0e0f1a" : "var(--text)",
                textAlign: "left"
              }}
            >
              row {row} {isSeed ? "(fixed rung)" : isChosen ? "(your rung)" : ""}
            </button>
          );
        })}
      </div>

      <button
        disabled={submitted}
        onClick={handleSubmit}
        style={{
          marginTop: 12,
          width: "100%",
          padding: 10,
          borderRadius: 10,
          border: "none",
          background: "var(--accent-2)",
          color: "#0e0f1a",
          fontWeight: 700
        }}
      >
        {submitted ? "Waiting for opponent..." : "Submit ladder"}
      </button>
    </div>
  );
}
