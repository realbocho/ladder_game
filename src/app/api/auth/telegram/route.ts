import { NextRequest } from "next/server";
import { requireUser, jsonError } from "@/lib/apiAuth";

export const runtime = "nodejs";

// POST /api/auth/telegram
// Called once on Mini App launch. Validates initData, creates/loads the
// user row, and returns their current state (credits, balance, tutorial
// status) so the client knows whether to show the tutorial or the lobby.
export async function POST(req: NextRequest) {
  try {
    const user = await requireUser(req);
    return Response.json({ user });
  } catch (e) {
    return jsonError(e);
  }
}
