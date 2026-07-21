import "server-only";
import { supabaseAdmin } from "./supabaseAdmin";
import { computePayout } from "./ladderEngine";
import { PAYOUT_MULTIPLIER, HOUSE_FEE_MULTIPLIER, NANOTON_PER_TON } from "./constants";

/**
 * Debit a player's balance by `amount` when they commit chips to the
 * pot (bet/raise/call). Practice mode debits practice_credits
 * (integer-ish credit units); real mode debits real_balance_nanoton
 * (amount is expressed in TON and converted to nanoton).
 */
export async function escrowContribution(
  userId: string,
  mode: "practice" | "real",
  amount: number
) {
  if (amount <= 0) return;

  if (mode === "practice") {
    const { data: user, error } = await supabaseAdmin
      .from("users")
      .select("practice_credits")
      .eq("id", userId)
      .single();
    if (error) throw new Error(error.message);
    if (user.practice_credits < amount) throw new Error("insufficient practice credits");

    const { error: updErr } = await supabaseAdmin
      .from("users")
      .update({ practice_credits: user.practice_credits - amount })
      .eq("id", userId);
    if (updErr) throw new Error(updErr.message);
  } else {
    const nanoAmount = BigInt(Math.round(amount * NANOTON_PER_TON));
    const { data: user, error } = await supabaseAdmin
      .from("users")
      .select("real_balance_nanoton")
      .eq("id", userId)
      .single();
    if (error) throw new Error(error.message);
    const balance = BigInt(user.real_balance_nanoton);
    if (balance < nanoAmount) throw new Error("insufficient TON balance");

    const { error: updErr } = await supabaseAdmin
      .from("users")
      .update({ real_balance_nanoton: (balance - nanoAmount).toString() })
      .eq("id", userId);
    if (updErr) throw new Error(updErr.message);

    await supabaseAdmin.from("transactions").insert({
      user_id: userId,
      type: "bet_lock",
      amount_nanoton: (-nanoAmount).toString(),
      status: "confirmed"
    });
  }
}

/**
 * Settle a finished match: pay the winner payoutMultiplier x stake and
 * record the house's houseFeeMultiplier x stake cut. Called both on a
 * ladder-game resolution and on a fold.
 */
export async function settleMatch(matchId: string, pot: number, mode: "practice" | "real", winnerId: string) {
  const { payout, houseFee } = computePayout(pot, PAYOUT_MULTIPLIER, HOUSE_FEE_MULTIPLIER);

  if (mode === "practice") {
    const { data: winner, error } = await supabaseAdmin
      .from("users")
      .select("practice_credits")
      .eq("id", winnerId)
      .single();
    if (error) throw new Error(error.message);

    await supabaseAdmin
      .from("users")
      .update({ practice_credits: winner.practice_credits + payout })
      .eq("id", winnerId);
  } else {
    const nanoPayout = BigInt(Math.round(payout * NANOTON_PER_TON));
    const { data: winner, error } = await supabaseAdmin
      .from("users")
      .select("real_balance_nanoton")
      .eq("id", winnerId)
      .single();
    if (error) throw new Error(error.message);

    const newBalance = BigInt(winner.real_balance_nanoton) + nanoPayout;
    await supabaseAdmin
      .from("users")
      .update({ real_balance_nanoton: newBalance.toString() })
      .eq("id", winnerId);

    await supabaseAdmin.from("transactions").insert([
      {
        user_id: winnerId,
        type: "payout",
        amount_nanoton: nanoPayout.toString(),
        match_id: matchId,
        status: "confirmed"
      },
      {
        user_id: winnerId, // logged against the match for accounting; not credited to any user balance
        type: "house_fee",
        amount_nanoton: Math.round(houseFee * NANOTON_PER_TON).toString(),
        match_id: matchId,
        status: "confirmed"
      }
    ]);
  }

  await supabaseAdmin
    .from("matches")
    .update({
      status: "completed",
      winner_id: winnerId,
      payout,
      house_fee: houseFee
    })
    .eq("id", matchId);

  return { payout, houseFee };
}
