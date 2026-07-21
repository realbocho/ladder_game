import { describe, it, expect } from "vitest";
import {
  generateSeedRungs,
  remainingRungBudget,
  validateRung,
  mergeRungs,
  resolveLadder,
  computePayout,
  DEFAULT_RUNG_ROWS,
  DEFAULT_MAX_RUNGS
} from "../src/lib/ladderEngine";

describe("generateSeedRungs", () => {
  it("returns exactly `count` distinct rows within bounds, sorted", () => {
    const rungs = generateSeedRungs(12, 3);
    expect(rungs).toHaveLength(3);
    const rows = rungs.map((r) => r.row);
    expect(new Set(rows).size).toBe(3);
    rows.forEach((r) => expect(r).toBeGreaterThanOrEqual(0));
    rows.forEach((r) => expect(r).toBeLessThan(12));
    expect(rows).toEqual([...rows].sort((a, b) => a - b));
  });

  it("throws if count exceeds rungRows", () => {
    expect(() => generateSeedRungs(2, 3)).toThrow();
  });

  it("is deterministic given an injected RNG", () => {
    const rand = () => 0; // j is always 0 in the Fisher-Yates loop
    const rungs = generateSeedRungs(5, 3, rand);
    expect(rungs.map((r) => r.row)).toEqual([1, 2, 3]);
  });
});

describe("remainingRungBudget", () => {
  it("splits the remaining budget evenly between two players", () => {
    expect(remainingRungBudget(3, 10)).toBe(3); // 7 remaining -> floor(7/2)=3
    expect(remainingRungBudget(0, 10)).toBe(5);
    expect(remainingRungBudget(10, 10)).toBe(0);
  });
});

describe("validateRung", () => {
  const rungRows = 12;
  const seed = [{ row: 1 }, { row: 5 }, { row: 9 }];

  it("accepts a valid, unoccupied row within budget", () => {
    expect(() => validateRung(2, rungRows, seed, [], 3)).not.toThrow();
  });

  it("rejects out-of-range rows", () => {
    expect(() => validateRung(-1, rungRows, seed, [], 3)).toThrow();
    expect(() => validateRung(12, rungRows, seed, [], 3)).toThrow();
  });

  it("rejects rows already used by the seed or the player", () => {
    expect(() => validateRung(1, rungRows, seed, [], 3)).toThrow();
    expect(() => validateRung(2, rungRows, seed, [{ row: 2 }], 3)).toThrow();
  });

  it("rejects once the player's budget is exhausted", () => {
    expect(() => validateRung(2, rungRows, seed, [{ row: 3 }, { row: 4 }, { row: 6 }], 3)).toThrow();
  });
});

describe("mergeRungs", () => {
  it("combines seed + both players, dropping row collisions", () => {
    const seed = [{ row: 0 }];
    const p1 = [{ row: 1 }, { row: 3 }];
    const p2 = [{ row: 3 }, { row: 4 }]; // row 3 collides with p1, dropped
    const merged = mergeRungs(seed, p1, p2, 10);
    expect(merged.map((r) => r.row)).toEqual([0, 1, 3, 4]);
  });

  it("caps the total at maxRungs", () => {
    const seed = [{ row: 0 }, { row: 1 }, { row: 2 }];
    const p1 = [{ row: 3 }, { row: 4 }, { row: 5 }];
    const p2 = [{ row: 6 }, { row: 7 }, { row: 8 }, { row: 9 }, { row: 10 }];
    const merged = mergeRungs(seed, p1, p2, 10);
    expect(merged).toHaveLength(10);
  });
});

describe("resolveLadder", () => {
  it("gives player1 the win with zero rungs (no swaps)", () => {
    const result = resolveLadder([]);
    expect(result.winningLane).toBe("player1");
    expect(result.player1FinalColumn).toBe(0);
    expect(result.player2FinalColumn).toBe(1);
  });

  it("swaps the winner with an odd number of rungs", () => {
    const result = resolveLadder([{ row: 0 }]);
    expect(result.winningLane).toBe("player2");
    expect(result.player1FinalColumn).toBe(1);
  });

  it("returns to the original winner with an even number of rungs", () => {
    const result = resolveLadder([{ row: 0 }, { row: 1 }]);
    expect(result.winningLane).toBe("player1");
  });

  it("always resolves the two players to complementary lanes", () => {
    for (let n = 0; n < 10; n++) {
      const rungs = Array.from({ length: n }, (_, i) => ({ row: i }));
      const result = resolveLadder(rungs);
      expect(result.player1FinalColumn).not.toBe(result.player2FinalColumn);
    }
  });
});

describe("computePayout", () => {
  it("pays the winner 1.8x stake and the house 0.2x stake, exactly consuming the pot", () => {
    const pot = 200; // two players staked 100 each
    const { stake, payout, houseFee } = computePayout(pot, 1.8, 0.2);
    expect(stake).toBe(100);
    expect(payout).toBe(180);
    expect(houseFee).toBe(20);
    expect(payout + houseFee).toBe(pot);
  });

  it("scales correctly for arbitrary pot sizes", () => {
    const { payout, houseFee } = computePayout(37, 1.8, 0.2);
    expect(Math.round((payout + houseFee) * 100) / 100).toBeCloseTo(37, 2);
  });

  it("rejects a negative pot", () => {
    expect(() => computePayout(-10)).toThrow();
  });
});

describe("full match simulation", () => {
  it("seed + player rungs -> merge -> resolve -> payout end to end", () => {
    const rungRows = DEFAULT_RUNG_ROWS;
    const seed = generateSeedRungs(rungRows, 3, () => 0.42);
    const p1Budget = remainingRungBudget(seed.length, DEFAULT_MAX_RUNGS);
    expect(p1Budget).toBeGreaterThan(0);

    const p1Rungs = [{ row: 0 }].filter((r) => !seed.some((s) => s.row === r.row));
    const p2Rungs: { row: number }[] = [];

    const merged = mergeRungs(seed, p1Rungs, p2Rungs, DEFAULT_MAX_RUNGS);
    const result = resolveLadder(merged);
    const { payout, houseFee } = computePayout(150, 1.8, 0.2);

    expect(["player1", "player2"]).toContain(result.winningLane);
    expect(payout).toBe(135);
    expect(houseFee).toBe(15);
  });
});
