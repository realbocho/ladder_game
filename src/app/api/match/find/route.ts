import { NextRequest } from "next/server";
import { requireUser, jsonError, ApiError } from "@/lib/apiAuth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { RUNG_ROWS } from "@/lib/constants";

export const runtime = "nodejs";

/**
 * POST /api/match/find
 * body: { mode: "practice" | "real", stake: number }
 *
 * Simple matchmaking: look for another queued player in the same mode
 * with the same proposed stake. If found, pair up and create a match.
 * Otherwise, join the queue and the client should poll GET
 * /api/match/find to see if it has been matched.
 *
 * NOTE: this uses a select-then-write pattern rather than a single
 * atomic Postgres transaction, so under heavy concurrent load two
 * requests could theoretically both claim the same queue row. For
 * production traffic, move this pairing logic into a `plpgsql` RPC
 * function (`select ... for update skip locked`) called via
 * supabaseAdmin.rpc(). Fine for an MVP / moderate traffic.
 */
export async function POST(req: NextRequest) {
  try {
    const user = await requireUser(req);
    const { mode, stake } = await req.json();

    if (mode !== "practice" && mode !== "real") throw new ApiError(400, "invalid mode");
    if (!(stake > 0)) throw new ApiError(400, "stake must be positive");

    if (mode === "real" && !user.wallet_address) {
      throw new ApiError(400, "connect a TON wallet before playing real mode");
    }
    if (mode === "practice" && user.practice_credits < stake) {
      throw new ApiError(400, "not enough practice credits");
    }

    // Look for an existing opponent waiting in the queue.
    const { data: waiting, error: findErr } = await supabaseAdmin
      .from("queue")
      .select("*")
      .eq("mode", mode)
      .eq("proposed_stake", stake)
      .neq("user_id", user.id)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();

    if (findErr) throw new ApiError(500, findErr.message);

    if (waiting) {
      // Pair up: remove them from the queue, create the match.
      await supabaseAdmin.from("queue").delete().eq("id", waiting.id);
      // Also clear any stale queue entry of our own.
      await supabaseAdmin.from("queue").delete().eq("user_id", user.id);

      const { data: match, error: matchErr } = await supabaseAdmin
        .from("matches")
        .insert({
          mode,
          status: "betting",
          player1_id: waiting.user_id,
          player2_id: user.id,
          currency: mode === "real" ? "TON" : "CREDIT",
          rung_rows: RUNG_ROWS,
          betting_turn: waiting.user_id
        })
        .select("*")
        .single();

      if (matchErr) throw new ApiError(500, matchErr.message);
      return Response.json({ status: "matched", match });
    }

    // No one waiting — join the queue ourselves.
    await supabaseAdmin.from("queue").delete().eq("user_id", user.id); // avoid duplicates
    await supabaseAdmin.from("queue").insert({ user_id: user.id, mode, proposed_stake: stake });

    return Response.json({ status: "waiting" });
  } catch (e) {
    return jsonError(e);
  }
}

// GET /api/match/find — poll while waiting in queue to see if a match was created.
export async function GET(req: NextRequest) {
  try {
    const user = await requireUser(req);

    const { data: match } = await supabaseAdmin
      .from("matches")
      .select("*")
      .or(`player1_id.eq.${user.id},player2_id.eq.${user.id}`)
      .in("status", ["betting", "drawing", "resolving"])
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (match) return Response.json({ status: "matched", match });

    const { data: queued } = await supabaseAdmin
      .from("queue")
      .select("*")
      .eq("user_id", user.id)
      .maybeSingle();

    return Response.json({ status: queued ? "waiting" : "idle" });
  } catch (e) {
    return jsonError(e);
  }
}
