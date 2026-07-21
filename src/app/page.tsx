"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { TonConnectUIProvider } from "@tonconnect/ui-react";
import { initTelegramApp } from "@/lib/telegramClient";
import { api } from "@/lib/apiClient";
import { supabase } from "@/lib/supabaseClient";
import Tutorial from "@/components/Tutorial";
import Lobby from "@/components/Lobby";
import BettingPanel from "@/components/BettingPanel";
import LadderEditor from "@/components/LadderEditor";
import LadderBoard from "@/components/LadderBoard";
import type { Match, MatchMode } from "@/types/game";

type Screen = "loading" | "tutorial" | "lobby" | "searching" | "match";

export default function Home() {
  const manifestUrl =
    process.env.NEXT_PUBLIC_TONCONNECT_MANIFEST_URL ?? "/tonconnect-manifest.json";

  return (
    <TonConnectUIProvider manifestUrl={manifestUrl}>
      <App />
    </TonConnectUIProvider>
  );
}

function App() {
  const [screen, setScreen] = useState<Screen>("loading");
  const [user, setUser] = useState<any>(null);
  const [match, setMatch] = useState<Match | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    initTelegramApp();
    api
      .authTelegram()
      .then(({ user }) => {
        setUser(user);
        setScreen(user.has_completed_tutorial ? "lobby" : "tutorial");
      })
      .catch((e) => setError(e.message));
  }, []);

  // Subscribe to realtime updates for the active match.
  useEffect(() => {
    if (!match?.id) return;
    const channel = supabase
      .channel(`match-${match.id}`)
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "matches", filter: `id=eq.${match.id}` },
        (payload) => setMatch(payload.new as Match)
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [match?.id]);

  const stopPolling = useCallback(() => {
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }, []);

  async function findMatch(mode: MatchMode, stake: number) {
    setError(null);
    try {
      const res = await api.findMatch(mode, stake);
      if (res.status === "matched") {
        setMatch(res.match);
        setScreen("match");
        return;
      }
      setScreen("searching");
      pollRef.current = setInterval(async () => {
        try {
          const poll = await api.pollMatch();
          if (poll.status === "matched") {
            stopPolling();
            setMatch(poll.match);
            setScreen("match");
          }
        } catch (e: any) {
          setError(e.message);
        }
      }, 2000);
    } catch (e: any) {
      setError(e.message);
    }
  }

  async function handleBetAction(action: "bet" | "raise" | "call" | "check" | "fold", amount?: number) {
    if (!match) return;
    setError(null);
    try {
      const res = await api.bet(match.id, action, amount);
      const refreshed = await api.getMatch(match.id);
      setMatch(refreshed.match);
      if (res.status === "folded") setScreen("lobby");
    } catch (e: any) {
      setError(e.message);
    }
  }

  async function handleLadderSubmit(rows: number[]) {
    if (!match) return;
    setError(null);
    try {
      const res = await api.submitLadder(match.id, rows);
      if (res.match) setMatch(res.match);
    } catch (e: any) {
      setError(e.message);
    }
  }

  function backToLobby() {
    setMatch(null);
    setScreen("lobby");
    api
      .authTelegram()
      .then(({ user }) => setUser(user))
      .catch(() => {});
  }

  if (screen === "loading") {
    return <Centered>Loading...</Centered>;
  }

  if (screen === "tutorial") {
    return <Tutorial onDone={() => setScreen("lobby")} />;
  }

  if (screen === "searching") {
    return <Centered>Finding an opponent...</Centered>;
  }

  if (screen === "match" && match) {
    const myRole: "player1" | "player2" = match.player1_id === user.id ? "player1" : "player2";
    return (
      <div style={{ maxWidth: 420, margin: "20px auto", display: "flex", flexDirection: "column", gap: 12 }}>
        {error && <ErrorBanner message={error} />}

        {match.status === "betting" && <BettingPanel match={match} myRole={myRole} onAction={handleBetAction} />}

        {match.status === "drawing" && (
          <LadderEditor
            rungRows={match.rung_rows}
            seedRungs={match.seed_rungs}
            budget={Math.floor((match.max_rungs - match.seed_rungs.length) / 2)}
            deadline={match.drawing_deadline}
            onSubmit={handleLadderSubmit}
          />
        )}

        {(match.status === "resolving" || match.status === "completed") && match.merged_rungs && (
          <>
            <LadderBoard rungRows={match.rung_rows} rungs={match.merged_rungs} winningLane={match.winning_lane} />
            <div className="card">
              <div>Payout: {match.payout}</div>
              <div style={{ color: "var(--muted)" }}>House fee: {match.house_fee}</div>
            </div>
            <button
              onClick={backToLobby}
              style={{ padding: 12, borderRadius: 10, border: "none", background: "var(--accent)", fontWeight: 700 }}
            >
              Back to lobby
            </button>
          </>
        )}
      </div>
    );
  }

  return (
    <>
      {error && <ErrorBanner message={error} />}
      <Lobby
        practiceCredits={user?.practice_credits ?? 0}
        realBalanceTon={(user?.real_balance_nanoton ?? 0) / 1_000_000_000}
        walletConnected={Boolean(user?.wallet_address)}
        onFindMatch={findMatch}
        searching={false}
      />
    </>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100vh", color: "var(--muted)" }}>
      {children}
    </div>
  );
}

function ErrorBanner({ message }: { message: string }) {
  return (
    <div style={{ maxWidth: 420, margin: "8px auto", padding: 10, borderRadius: 8, background: "#3a1f28", color: "var(--lose)" }}>
      {message}
    </div>
  );
}
