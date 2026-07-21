/**
 * Heads-up (1v1) betting round state machine: bet / raise / call / check
 * / fold. Pure function, no I/O — the API route persists the resulting
 * state to Supabase.
 *
 * Rules (standard heads-up poker-style, simplified):
 * - "check" is only legal when nothing is owed (contribution === current bet).
 *   Two checks in a row closes the round.
 * - "bet" opens a wager when current_bet is 0.
 * - "raise" increases an existing current_bet.
 * - "call" matches the outstanding bet and always closes the round.
 * - "fold" ends the match immediately; the opponent takes the pot.
 */

export type BetAction = "bet" | "raise" | "call" | "check" | "fold";

export interface BettingState {
  pot: number;
  currentBet: number;
  player1Contribution: number;
  player2Contribution: number;
  bettingTurn: "player1" | "player2";
  lastAction: BetAction | null;
  lastActionBy: "player1" | "player2" | null;
  roundClosed: boolean;
  folded: "player1" | "player2" | null;
}

export function initialBettingState(bettingTurn: "player1" | "player2" = "player1"): BettingState {
  return {
    pot: 0,
    currentBet: 0,
    player1Contribution: 0,
    player2Contribution: 0,
    bettingTurn,
    lastAction: null,
    lastActionBy: null,
    roundClosed: false,
    folded: null
  };
}

export function applyBetAction(
  state: BettingState,
  actor: "player1" | "player2",
  action: BetAction,
  amount = 0
): BettingState {
  if (state.roundClosed) throw new Error("betting round is already closed");
  if (state.bettingTurn !== actor) throw new Error("not your turn");

  const opponent: "player1" | "player2" = actor === "player1" ? "player2" : "player1";
  const contributionKey = actor === "player1" ? "player1Contribution" : "player2Contribution";
  const actorContribution = state[contributionKey];

  const next: BettingState = { ...state };

  switch (action) {
    case "fold": {
      next.folded = actor;
      next.roundClosed = true;
      next.lastAction = "fold";
      next.lastActionBy = actor;
      return next;
    }

    case "check": {
      if (actorContribution !== state.currentBet) {
        throw new Error("cannot check while a bet is outstanding — call or fold");
      }
      next.lastAction = "check";
      next.lastActionBy = actor;
      if (state.lastAction === "check" && state.lastActionBy === opponent) {
        next.roundClosed = true;
      } else {
        next.bettingTurn = opponent;
      }
      return next;
    }

    case "bet": {
      if (state.currentBet !== 0) throw new Error("a bet is already outstanding — use raise");
      if (amount <= 0) throw new Error("bet amount must be positive");
      next[contributionKey] = actorContribution + amount;
      next.currentBet = actorContribution + amount;
      next.pot = state.pot + amount;
      next.bettingTurn = opponent;
      next.lastAction = "bet";
      next.lastActionBy = actor;
      return next;
    }

    case "raise": {
      if (state.currentBet === 0) throw new Error("nothing to raise — use bet");
      if (amount <= state.currentBet) throw new Error("raise must exceed the current bet");
      const diff = amount - actorContribution;
      if (diff <= 0) throw new Error("invalid raise amount");
      next[contributionKey] = amount;
      next.currentBet = amount;
      next.pot = state.pot + diff;
      next.bettingTurn = opponent;
      next.lastAction = "raise";
      next.lastActionBy = actor;
      return next;
    }

    case "call": {
      if (state.currentBet <= actorContribution) {
        throw new Error("nothing to call — check instead");
      }
      const diff = state.currentBet - actorContribution;
      next[contributionKey] = state.currentBet;
      next.pot = state.pot + diff;
      next.lastAction = "call";
      next.lastActionBy = actor;
      next.roundClosed = true;
      return next;
    }

    default:
      throw new Error(`unknown action: ${action}`);
  }
}
