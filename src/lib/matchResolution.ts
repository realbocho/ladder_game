import "server-only";
import { supabaseAdmin } from "./supabaseAdmin";
import { mergeRungs, resolveLadder } from "./ladderEngine";
import { settleMatch } from "./matchLedger";
import { MAX_RUNGS } from "./constants";
import { ApiError } from "./apiAuth";

/**
 * Merge both players' rungs with the seed, trace the ladder, settle the
 * pot, and mark the match completed. Called either as soon as both
 * players have submitted (from the ladder route) or by the cron
 * timeout sweep once the drawing deadline passes.
 */
export async function resolveMatch(matchId: string) {
  const { data: match, error } = await supabaseAdmin
    .from("matches")
    .select("*")
    .eq("id", matchId)
    .single();
  if (error || !match) throw new ApiError(404, "match not found");
  if (match.status === "completed") return match; // already resolved, idempotent

  const merged = mergeRungs(match.seed_rungs, match.player1_rungs, match.player2_rungs, MAX_RUNGS);
  const result = resolveLadder(merged);

  const winnerId = result.winningLane === "player1" ? match.player1_id : match.player2_id;

  await supabaseAdmin
    .from("matches")
    .update({
      merged_rungs: merged,
      winning_lane: result.winningLane,
      status: "resolving"
    })
    .eq("id", matchId);

  await settleMatch(matchId, match.pot, match.mode, winnerId);

  const { data: finalMatch } = await supabaseAdmin.from("matches").select("*").eq("id", matchId).single();
  return finalMatch;
}
