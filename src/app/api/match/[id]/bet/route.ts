import { NextRequest } from "next/server";
import { requireUser, jsonError, ApiError } from "@/lib/apiAuth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { applyBetAction, initialBettingState, BettingState } from "@/lib/betting";
import { escrowContribution, settleMatch } from "@/lib/matchLedger";
import { generateSeedRungs, DEFAULT_SEED_RUNG_COUNT } from "@/lib/ladderEngine";
import { DRAWING_PHASE_SECONDS } from "@/lib/constants";

export const runtime = "nodejs";

// POST /api/match/[id]/bet   body: { action: "bet"|"raise"|"call"|"check"|"fold", amount?: number }
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const user = await requireUser(req);
    const { action, amount = 0 } = await req.json();

    const { data: match, error } = await supabaseAdmin
      .from("matches")
      .select("*")
      .eq("id", params.id)
      .single();
    if (error || !match) throw new ApiError(404, "match not found");
    if (match.status !== "betting") throw new ApiError(400, "match is not in the betting phase");

    const role: "player1" | "player2" =
      match.player1_id === user.id ? "player1" : match.player2_id === user.id ? "player2" : (null as any);
    if (!role) throw new ApiError(403, "you are not in this match");

    const turnRole = match.betting_turn === match.player1_id ? "player1" : "player2";

    const state: BettingState = {
      pot: match.pot,
      currentBet: match.current_bet,
      player1Contribution: match.player1_contribution,
      player2Contribution: match.player2_contribution,
      bettingTurn: turnRole,
      lastAction: match.last_action,
      lastActionBy: match.last_action_by === match.player1_id ? "player1" : match.last_action_by === match.player2_id ? "player2" : null,
      roundClosed: false,
      folded: null
    };

    const next = applyBetAction(state, role, action, amount);

    // Escrow the newly-added contribution for this action (bet/raise/call).
    const contributionKey = role === "player1" ? "player1Contribution" : "player2Contribution";
    const diff = next[contributionKey] - state[contributionKey];
    if (diff > 0) {
      await escrowContribution(user.id, match.mode, diff);
    }

    const nextTurnUserId =
      next.bettingTurn === "player1" ? match.player1_id : match.player2_id;
    const lastActionByUserId = user.id;

    if (next.folded) {
      const winnerId = role === "player1" ? match.player2_id : match.player1_id;
      const { payout, houseFee } = await settleMatch(match.id, next.pot, match.mode, winnerId);
      return Response.json({ status: "folded", winnerId, payout, houseFee });
    }

    if (next.roundClosed) {
      // Move to the drawing phase: seed the ladder and start the timer.
      const seedRungs = generateSeedRungs(match.rung_rows, DEFAULT_SEED_RUNG_COUNT);
      const deadline = new Date(Date.now() + DRAWING_PHASE_SECONDS * 1000).toISOString();

      const { error: updErr } = await supabaseAdmin
        .from("matches")
        .update({
          status: "drawing",
          pot: next.pot,
          current_bet: next.currentBet,
          player1_contribution: next.player1Contribution,
          player2_contribution: next.player2Contribution,
          last_action: action,
          last_action_by: lastActionByUserId,
          seed_rungs: seedRungs,
          drawing_deadline: deadline
        })
        .eq("id", match.id);
      if (updErr) throw new ApiError(500, updErr.message);

      return Response.json({ status: "drawing_started", seedRungs, drawingDeadline: deadline });
    }

    const { error: updErr } = await supabaseAdmin
      .from("matches")
      .update({
        pot: next.pot,
        current_bet: next.currentBet,
        player1_contribution: next.player1Contribution,
        player2_contribution: next.player2Contribution,
        betting_turn: nextTurnUserId,
        last_action: action,
        last_action_by: lastActionByUserId
      })
      .eq("id", match.id);
    if (updErr) throw new ApiError(500, updErr.message);

    return Response.json({ status: "ok" });
  } catch (e) {
    return jsonError(e);
  }
}
