import { NextRequest } from "next/server";
import { requireUser, jsonError, ApiError } from "@/lib/apiAuth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { PRACTICE_STARTING_CREDITS } from "@/lib/constants";

export const runtime = "nodejs";

// POST /api/wallet/connect   body: { address: string }
// Called after the TonConnect UI flow succeeds client-side. Records the
// wallet address and, on first connect only, grants the practice-mode
// starting credits.
export async function POST(req: NextRequest) {
  try {
    const user = await requireUser(req);
    const { address } = await req.json();
    if (!address || typeof address !== "string") throw new ApiError(400, "address is required");

    const grantingFirstCredits = !user.wallet_address;

    const { data: updated, error } = await supabaseAdmin
      .from("users")
      .update({
        wallet_address: address,
        practice_credits: grantingFirstCredits
          ? user.practice_credits + PRACTICE_STARTING_CREDITS
          : user.practice_credits
      })
      .eq("id", user.id)
      .select("*")
      .single();

    if (error) throw new ApiError(500, error.message);

    return Response.json({ user: updated, grantedPracticeCredits: grantingFirstCredits });
  } catch (e) {
    return jsonError(e);
  }
}
