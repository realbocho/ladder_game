"use client";

import { useState } from "react";
import WalletConnect from "./WalletConnect";
import type { MatchMode } from "@/types/game";

export default function Lobby({
  practiceCredits,
  realBalanceTon,
  walletConnected,
  onFindMatch,
  searching
}: {
  practiceCredits: number;
  realBalanceTon: number;
  walletConnected: boolean;
  onFindMatch: (mode: MatchMode, stake: number) => void;
  searching: boolean;
}) {
  const [mode, setMode] = useState<MatchMode>("practice");
  const [stake, setStake] = useState(10);

  return (
    <div style={{ maxWidth: 420, margin: "20px auto", display: "flex", flexDirection: "column", gap: 12 }}>
      <WalletConnect />

      <div className="card">
        <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
          <ModeButton active={mode === "practice"} onClick={() => setMode("practice")} label="Practice" />
          <ModeButton
            active={mode === "real"}
            onClick={() => setMode("real")}
            label="Real TON"
            disabled={!walletConnected}
          />
        </div>

        <div style={{ color: "var(--muted)", marginBottom: 12 }}>
          {mode === "practice"
            ? `Balance: ${practiceCredits} credits`
            : `Balance: ${realBalanceTon.toFixed(3)} TON`}
        </div>

        <label style={{ fontSize: 12, color: "var(--muted)" }}>Opening stake</label>
        <input
          type="number"
          min={1}
          value={stake}
          onChange={(e) => setStake(Number(e.target.value))}
          style={{
            width: "100%",
            padding: 10,
            marginTop: 4,
            marginBottom: 12,
            borderRadius: 8,
            border: "1px solid #333756",
            background: "transparent",
            color: "var(--text)"
          }}
        />

        <button
          disabled={searching || (mode === "real" && !walletConnected)}
          onClick={() => onFindMatch(mode, stake)}
          style={{
            width: "100%",
            padding: 12,
            borderRadius: 10,
            border: "none",
            fontWeight: 700,
            background: "var(--accent)",
            color: "#0e0f1a"
          }}
        >
          {searching ? "Finding opponent..." : "Find match"}
        </button>

        {mode === "real" && !walletConnected && (
          <div style={{ marginTop: 8, fontSize: 12, color: "var(--lose)" }}>Connect a TON wallet to play real mode.</div>
        )}
      </div>
    </div>
  );
}

function ModeButton({
  active,
  onClick,
  label,
  disabled
}: {
  active: boolean;
  onClick: () => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      style={{
        flex: 1,
        padding: 10,
        borderRadius: 8,
        border: active ? "2px solid var(--accent)" : "1px solid #333756",
        background: active ? "#1c2340" : "transparent",
        color: disabled ? "var(--muted)" : "var(--text)",
        fontWeight: 600
      }}
    >
      {label}
    </button>
  );
}
