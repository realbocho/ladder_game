"use client";

import { useState } from "react";
import type { Match } from "@/types/game";

export default function BettingPanel({
  match,
  myRole,
  onAction
}: {
  match: Match;
  myRole: "player1" | "player2";
  onAction: (action: "bet" | "raise" | "call" | "check" | "fold", amount?: number) => void;
}) {
  const [amount, setAmount] = useState(10);

  const myTurn = match.betting_turn === (myRole === "player1" ? match.player1_id : match.player2_id);
  const canCheck = match.current_bet === 0;
  const canCall = match.current_bet > 0;

  return (
    <div className="card">
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
        <div>Pot: {match.pot}</div>
        <div>Current bet: {match.current_bet}</div>
      </div>

      {!myTurn && <div style={{ color: "var(--muted)" }}>Waiting for opponent's action...</div>}

      {myTurn && (
        <>
          <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
            <input
              type="number"
              min={1}
              value={amount}
              onChange={(e) => setAmount(Number(e.target.value))}
              style={{
                flex: 1,
                padding: 8,
                borderRadius: 8,
                border: "1px solid #333756",
                background: "transparent",
                color: "var(--text)"
              }}
            />
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            {canCheck && (
              <ActionButton label="Check" onClick={() => onAction("check")} />
            )}
            {!canCheck && (
              <ActionButton label="Call" onClick={() => onAction("call")} />
            )}
            {match.current_bet === 0 ? (
              <ActionButton label="Bet" onClick={() => onAction("bet", amount)} />
            ) : (
              <ActionButton label="Raise" onClick={() => onAction("raise", amount)} />
            )}
            <ActionButton label="Fold" onClick={() => onAction("fold")} danger />
          </div>
        </>
      )}
    </div>
  );
}

function ActionButton({ label, onClick, danger }: { label: string; onClick: () => void; danger?: boolean }) {
  return (
    <button
      onClick={onClick}
      style={{
        padding: 10,
        borderRadius: 10,
        border: "none",
        fontWeight: 700,
        background: danger ? "var(--lose)" : "var(--accent)",
        color: "#0e0f1a"
      }}
    >
      {label}
    </button>
  );
}
