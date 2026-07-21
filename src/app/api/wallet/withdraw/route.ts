import { NextRequest } from "next/server";
import { requireUser, jsonError, ApiError } from "@/lib/apiAuth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { sendTonWithdrawal, tonToNanoton } from "@/lib/ton";

export const runtime = "nodejs";

// POST /api/wallet/withdraw   body: { amountTon: number }
// Debits the user's real_balance_nanoton ledger and sends an on-chain
// TON transfer from the project custodial wallet. The ledger is debited
// BEFORE the on-chain send so a user can never withdraw twice from a
// double-submit; if the on-chain send fails, the debit is reverted and
// the transaction row marked failed.
export async function POST(req: NextRequest) {
  try {
    const user = await requireUser(req);
    const { amountTon } = await req.json();
    if (!(amountTon > 0)) throw new ApiError(400, "amountTon must be positive");
    if (!user.wallet_address) throw new ApiError(400, "connect a TON wallet first");

    const nanoAmount = tonToNanoton(amountTon);
    const balance = BigInt(user.real_balance_nanoton);
    if (balance < nanoAmount) throw new ApiError(400, "insufficient balance");

    const { error: debitErr } = await supabaseAdmin
      .from("users")
      .update({ real_balance_nanoton: (balance - nanoAmount).toString() })
      .eq("id", user.id);
    if (debitErr) throw new ApiError(500, debitErr.message);

    const { data: txRow } = await supabaseAdmin
      .from("transactions")
      .insert({
        user_id: user.id,
        type: "withdrawal",
        amount_nanoton: nanoAmount.toString(),
        status: "pending"
      })
      .select("*")
      .single();

    try {
      const { txHash } = await sendTonWithdrawal(user.wallet_address, nanoAmount);
      await supabaseAdmin
        .from("transactions")
        .update({ status: "confirmed", tx_hash: txHash })
        .eq("id", txRow.id);
      return Response.json({ status: "sent", txHash });
    } catch (sendErr: any) {
      // Revert the debit and mark the transaction failed.
      await supabaseAdmin
        .from("users")
        .update({ real_balance_nanoton: balance.toString() })
        .eq("id", user.id);
      await supabaseAdmin.from("transactions").update({ status: "failed" }).eq("id", txRow.id);
      throw new ApiError(502, `withdrawal failed and was reverted: ${sendErr.message}`);
    }
  } catch (e) {
    return jsonError(e);
  }
}
