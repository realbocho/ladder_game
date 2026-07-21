import { NextRequest } from "next/server";
import { requireUser, jsonError, ApiError } from "@/lib/apiAuth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

export const runtime = "nodejs";

// GET /api/match/[id] — poll/refresh full match state. The client also
// subscribes to this row via Supabase Realtime for push updates; this
// endpoint is the reliable fallback / initial fetch.
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const user = await requireUser(req);
    const { data: match, error } = await supabaseAdmin
      .from("matches")
      .select("*")
      .eq("id", params.id)
      .single();
    if (error || !match) throw new ApiError(404, "match not found");
    if (match.player1_id !== user.id && match.player2_id !== user.id) {
      throw new ApiError(403, "you are not in this match");
    }
    return Response.json({ match });
  } catch (e) {
    return jsonError(e);
  }
}
