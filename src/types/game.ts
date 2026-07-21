export type MatchMode = "practice" | "real";
export type MatchStatus = "betting" | "drawing" | "resolving" | "completed" | "cancelled";
export type BetAction = "bet" | "raise" | "call" | "check" | "fold";
export type Lane = "player1" | "player2";

export interface Rung {
  row: number;
}

export interface LadderPathStep {
  row: number;
  column: 0 | 1;
}

export interface LadderResult {
  player1FinalColumn: 0 | 1;
  player2FinalColumn: 0 | 1;
  winningLane: Lane;
  player1Path: LadderPathStep[];
  player2Path: LadderPathStep[];
}

export interface PayoutResult {
  stake: number;
  payout: number;
  houseFee: number;
}

export interface Match {
  id: string;
  mode: MatchMode;
  status: MatchStatus;
  player1_id: string;
  player2_id: string | null;
  currency: "CREDIT" | "TON";
  pot: number;
  current_bet: number;
  betting_turn: string | null;
  rung_rows: number;
  max_rungs: number;
  seed_rungs: Rung[];
  player1_rungs: Rung[];
  player2_rungs: Rung[];
  merged_rungs: Rung[] | null;
  drawing_deadline: string | null;
  winner_id: string | null;
  winning_lane: Lane | null;
  payout: number | null;
  house_fee: number | null;
}
