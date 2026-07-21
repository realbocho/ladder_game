/**
 * Core ladder (Amidakuji) game engine. Pure functions, no I/O, fully
 * unit-testable — see tests/ladderEngine.test.ts.
 *
 * Model
 * -----
 * A ladder has `rungRows` horizontal slots (rows 0..rungRows-1, top to
 * bottom) between two vertical lanes: column 0 ("player1" lane) and
 * column 1 ("player2" lane). A rung at a given row connects the two
 * lanes; a token crossing that row swaps lanes.
 *
 * Both players start at the top of their own lane (player1 -> column 0,
 * player2 -> column 1). The bottom of column 0 is labelled "player1
 * wins" and the bottom of column 1 is labelled "player2 wins" — but
 * because rungs swap lanes, a player's own token can easily end up
 * sliding into the opponent's label. That unpredictability is the game.
 *
 * Lifecycle
 * ---------
 * 1. generateSeedRungs()  -> 3 random rungs placed before either player acts.
 * 2. Each player privately adds up to `maxPerPlayer` more rungs during
 *    their drawing window (see addRung / validateRung).
 * 3. mergeRungs()         -> combine seed + both players' rungs into one
 *    ladder, capped at `maxRungs` total, with row collisions resolved
 *    deterministically (first-submitted rung at a row wins; later
 *    duplicate is dropped so the ladder never has two rungs stacked on
 *    the same row).
 * 4. resolveLadder()      -> trace both tokens through the merged ladder
 *    to find the winner.
 * 5. computePayout()      -> split the pot 1.8x to the winner / 0.2x to
 *    the house (both measured against a single player's stake, since a
 *    balanced pot = 2x one player's stake at showdown).
 */

import type { Lane, LadderPathStep, LadderResult, PayoutResult, Rung } from "@/types/game";

export const DEFAULT_RUNG_ROWS = 12;
export const DEFAULT_SEED_RUNG_COUNT = 3;
export const DEFAULT_MAX_RUNGS = 10;

/** Deterministic-shape RNG hook so tests can inject a seeded generator. */
export type RandomFn = () => number;

/**
 * Pick `count` distinct rows out of [0, rungRows) at random.
 */
export function generateSeedRungs(
  rungRows: number = DEFAULT_RUNG_ROWS,
  count: number = DEFAULT_SEED_RUNG_COUNT,
  rand: RandomFn = Math.random
): Rung[] {
  if (count > rungRows) {
    throw new Error("count cannot exceed rungRows");
  }
  const rows = Array.from({ length: rungRows }, (_, i) => i);
  // Fisher-Yates partial shuffle
  for (let i = rows.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [rows[i], rows[j]] = [rows[j], rows[i]];
  }
  return rows
    .slice(0, count)
    .sort((a, b) => a - b)
    .map((row) => ({ row }));
}

/**
 * How many more rungs a single player may still add, given what's
 * already been placed (seed + both players so far), split evenly.
 */
export function remainingRungBudget(
  seedCount: number,
  maxRungs: number = DEFAULT_MAX_RUNGS
): number {
  const remaining = Math.max(0, maxRungs - seedCount);
  return Math.floor(remaining / 2);
}

export function isRowTaken(row: number, ...rungLists: Rung[][]): boolean {
  return rungLists.some((list) => list.some((r) => r.row === row));
}

/**
 * Validate a player's proposed rung placement against the current
 * board state. Throws with a user-facing message on invalid input —
 * callers (API routes) should catch and surface the message.
 */
export function validateRung(
  row: number,
  rungRows: number,
  seedRungs: Rung[],
  ownRungs: Rung[],
  budget: number
): void {
  if (!Number.isInteger(row) || row < 0 || row >= rungRows) {
    throw new Error(`row must be an integer between 0 and ${rungRows - 1}`);
  }
  if (ownRungs.length >= budget) {
    throw new Error(`you can only place ${budget} rungs`);
  }
  if (isRowTaken(row, seedRungs, ownRungs)) {
    throw new Error("that row is already occupied on your ladder");
  }
}

/**
 * Merge the seed rungs with both players' submitted rungs into one
 * ladder. Row collisions between player1 and player2 (each drew
 * without seeing the other's board) are resolved by keeping player1's
 * rung and dropping player2's duplicate — deterministic and simple.
 * The combined list is capped at maxRungs.
 */
export function mergeRungs(
  seedRungs: Rung[],
  player1Rungs: Rung[],
  player2Rungs: Rung[],
  maxRungs: number = DEFAULT_MAX_RUNGS
): Rung[] {
  const seen = new Set<number>();
  const merged: Rung[] = [];

  for (const list of [seedRungs, player1Rungs, player2Rungs]) {
    for (const rung of list) {
      if (seen.has(rung.row)) continue;
      seen.add(rung.row);
      merged.push(rung);
      if (merged.length >= maxRungs) {
        return merged.sort((a, b) => a.row - b.row);
      }
    }
  }
  return merged.sort((a, b) => a.row - b.row);
}

function tracePath(startColumn: 0 | 1, sortedRungs: Rung[]): { final: 0 | 1; path: LadderPathStep[] } {
  let column: 0 | 1 = startColumn;
  const path: LadderPathStep[] = [];
  for (const rung of sortedRungs) {
    column = column === 0 ? 1 : 0;
    path.push({ row: rung.row, column });
  }
  return { final: column, path };
}

/**
 * Trace both players' tokens through the merged ladder and determine
 * the winning lane. With exactly two lanes, the result is equivalent
 * to the parity of the rung count, but we simulate row-by-row so the
 * frontend can animate the exact path and so this generalizes if the
 * board is ever extended beyond two lanes.
 */
export function resolveLadder(mergedRungs: Rung[]): LadderResult {
  const sorted = [...mergedRungs].sort((a, b) => a.row - b.row);
  const p1 = tracePath(0, sorted);
  const p2 = tracePath(1, sorted);

  // Sanity check: with two lanes the outcome must be complementary.
  if (p1.final === p2.final) {
    throw new Error("invalid ladder: both players resolved to the same lane");
  }

  const winningLane: Lane = p1.final === 0 ? "player1" : "player2";

  return {
    player1FinalColumn: p1.final,
    player2FinalColumn: p2.final,
    winningLane,
    player1Path: p1.path,
    player2Path: p2.path
  };
}

/**
 * Payout math. Pot is assumed balanced (both players have equal amounts
 * committed at showdown, i.e. pot = 2 * stake) which betting rounds
 * enforce by requiring a call/check to close. Winner receives
 * payoutMultiplier * stake, house keeps houseFeeMultiplier * stake, and
 * by design payoutMultiplier + houseFeeMultiplier === 2 so the full pot
 * is always distributed with nothing left over and nothing overdrawn.
 */
export function computePayout(
  pot: number,
  payoutMultiplier = 1.8,
  houseFeeMultiplier = 0.2
): PayoutResult {
  if (pot < 0) throw new Error("pot cannot be negative");
  const divisor = payoutMultiplier + houseFeeMultiplier; // expected to equal 2.0
  const stake = pot / 2;
  const payout = round2(pot * (payoutMultiplier / divisor));
  const houseFee = round2(pot * (houseFeeMultiplier / divisor));
  return { stake: round2(stake), payout, houseFee };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
