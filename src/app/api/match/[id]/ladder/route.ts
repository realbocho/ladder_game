import { NextRequest } from "next/server";
import { requireUser, jsonError, ApiError } from "@/lib/apiAuth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { validateRung, remainingRungBudget } from "@/lib/ladderEngine";
import { resolveMatch } from "@/lib/matchResolution";

export const runtime = "nodejs";

// POST /api/match/[id]/ladder   body: { rows: number[] }
// Submits a player's chosen rungs for the drawing phase (all at once).
// If both players have submitted, resolves the match immediately;
// otherwise the opponent still has until drawing_deadline, after which
// /api/cron/timeout will resolve using whatever was submitted.
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const user = await requireUser(req);
    const { rows } = await req.json();
    if (!Array.isArray(rows)) throw new ApiError(400, "rows must be an array of integers");

    const { data: match, error } = await supabaseAdmin
      .from("matches")
      .select("*")
      .eq("id", params.id)
      .single();
    if (error || !match) throw new ApiError(404, "match not found");
    if (match.status !== "drawing") throw new ApiError(400, "match is not in the drawing phase");
    if (match.drawing_deadline && new Date(match.drawing_deadline).getTime() < Date.now()) {
      throw new ApiError(400, "drawing time is up");
    }

    const isPlayer1 = match.player1_id === user.id;
    const isPlayer2 = match.player2_id === user.id;
    if (!isPlayer1 && !isPlayer2) throw new ApiError(403, "you are not in this match");
    if ((isPlayer1 && match.player1_submitted) || (isPlayer2 && match.player2_submitted)) {
      throw new ApiError(400, "you already submitted your ladder");
    }

    const budget = remainingRungBudget(match.seed_rungs.length, match.max_rungs);
    if (rows.length > budget) throw new ApiError(400, `you may only place up to ${budget} rungs`);

    const ownRungs: { row: number }[] = [];
    for (const row of rows) {
      validateRung(row, match.rung_rows, match.seed_rungs, ownRungs, budget);
      ownRungs.push({ row });
    }

    const updates: Record<string, unknown> = {};
    if (isPlayer1) {
      updates.player1_rungs = ownRungs;
      updates.player1_submitted = true;
    } else {
      updates.player2_rungs = ownRungs;
      updates.player2_submitted = true;
    }

    const { data: updated, error: updErr } = await supabaseAdmin
      .from("matches")
      .update(updates)
      .eq("id", match.id)
      .select("*")
      .single();
    if (updErr) throw new ApiError(500, updErr.message);

    const bothSubmitted =
      (isPlayer1 ? true : updated.player1_submitted) && (isPlayer2 ? true : updated.player2_submitted);

    if (bothSubmitted) {
      const resolved = await resolveMatch(match.id);
      return Response.json({ status: "resolved", match: resolved });
    }

    return Response.json({ status: "submitted", waitingForOpponent: true });
  } catch (e) {
    return jsonError(e);
  }
}
