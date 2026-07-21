import { NextRequest } from "next/server";
import { requireUser, jsonError } from "@/lib/apiAuth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

export const runtime = "nodejs";

// POST /api/tutorial/complete
// Marks the guided single-player walkthrough as done so the client
// goes straight to the lobby on future launches.
export async function POST(req: NextRequest) {
  try {
    const user = await requireUser(req);
    await supabaseAdmin.from("users").update({ has_completed_tutorial: true }).eq("id", user.id);
    await supabaseAdmin
      .from("tutorial_sessions")
      .upsert({ user_id: user.id, completed: true, step: 999 }, { onConflict: "user_id" });
    return Response.json({ status: "ok" });
  } catch (e) {
    return jsonError(e);
  }
}
