"use client";

import { useState } from "react";
import LadderBoard from "./LadderBoard";
import LadderEditor from "./LadderEditor";
import { generateSeedRungs, mergeRungs, resolveLadder } from "@/lib/ladderEngine";
import { api } from "@/lib/apiClient";

const STEPS = [
  {
    title: "Welcome to Ladder Duel",
    body: "Two players face off on a ladder. Each bottom slot is labelled either \"1P WIN\" or \"2P WIN\". Whoever's path ends on their opponent's label loses the pot."
  },
  {
    title: "Set the pot",
    body: "Before drawing, you and your opponent negotiate the pot using bet, raise, call, check, or fold — just like a quick poker round."
  },
  {
    title: "Draw the ladder",
    body: "The board starts with 3 random rungs. You then have a short timer to add up to a few more rungs of your own — your opponent draws blind on their own copy at the same time."
  },
  {
    title: "Reveal & payout",
    body: "Both ladders merge into one. Trace the path to see who wins. The winner is paid 1.8x their stake; the house keeps 0.2x as a fee."
  }
];

const DEMO_RUNG_ROWS = 8;
const DEMO_BUDGET = 2;

export default function Tutorial({ onDone }: { onDone: () => void }) {
  const [stepIdx, setStepIdx] = useState(0);
  const [practiceRungs] = useState(() => generateSeedRungs(DEMO_RUNG_ROWS, 3));
  const [result, setResult] = useState<null | { rungs: any[]; winningLane: "player1" | "player2" }>(null);

  const inWalkthrough = stepIdx < STEPS.length;

  function handlePracticeSubmit(rows: number[]) {
    const yourRungs = rows.map((row) => ({ row }));
    // Simulate a friendly bot opponent adding one random rung too.
    const botRow = Array.from({ length: DEMO_RUNG_ROWS }, (_, i) => i).find(
      (r) => !practiceRungs.some((s) => s.row === r) && !yourRungs.some((y) => y.row === r)
    );
    const botRungs = botRow !== undefined ? [{ row: botRow }] : [];

    const merged = mergeRungs(practiceRungs, yourRungs, botRungs, 6);
    const resolved = resolveLadder(merged);
    setResult({ rungs: merged, winningLane: resolved.winningLane });
  }

  async function finish() {
    try {
      await api.completeTutorial();
    } catch (e) {
      console.error("failed to mark tutorial complete", e);
    }
    onDone();
  }

  if (inWalkthrough) {
    const step = STEPS[stepIdx];
    return (
      <div className="card" style={{ maxWidth: 420, margin: "40px auto" }}>
        <h2 style={{ marginTop: 0 }}>{step.title}</h2>
        <p style={{ color: "var(--muted)" }}>{step.body}</p>
        <div style={{ display: "flex", justifyContent: "space-between", marginTop: 16 }}>
          <span style={{ color: "var(--muted)", fontSize: 12 }}>
            {stepIdx + 1} / {STEPS.length}
          </span>
          <button
            onClick={() => setStepIdx((i) => i + 1)}
            style={{ padding: "8px 16px", borderRadius: 8, border: "none", background: "var(--accent)", fontWeight: 700 }}
          >
            {stepIdx === STEPS.length - 1 ? "Try it" : "Next"}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div style={{ maxWidth: 420, margin: "20px auto" }}>
      <h3>Practice round — no money involved</h3>
      {!result && (
        <LadderEditor
          rungRows={DEMO_RUNG_ROWS}
          seedRungs={practiceRungs}
          budget={DEMO_BUDGET}
          deadline={null}
          onSubmit={handlePracticeSubmit}
        />
      )}
      {result && (
        <>
          <LadderBoard rungRows={DEMO_RUNG_ROWS} rungs={result.rungs} winningLane={result.winningLane} />
          <button
            onClick={finish}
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
            Got it — take me to the lobby
          </button>
        </>
      )}
    </div>
  );
}
