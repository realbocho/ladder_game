import { NextRequest } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { fetchIncomingTransactions, extractMemo } from "@/lib/ton";

export const runtime = "nodejs";

/**
 * GET /api/cron/check-deposits?secret=CRON_SECRET
 *
 * Configure this as a second cron-job.org job, e.g. every 1 minute.
 * Scans recent incoming transactions on the project wallet, matches
 * each one's comment/memo against a user's deposit_memo, and credits
 * their real_balance_nanoton once (deduped by tx hash via the unique
 * index on transactions.tx_hash).
 */
export async function GET(req: NextRequest) {
  const secret = req.nextUrl.searchParams.get("secret") ?? req.headers.get("x-cron-secret");
  if (secret !== process.env.CRON_SECRET) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  const walletAddress = process.env.PROJECT_WALLET_ADDRESS;
  const apiKey = process.env.TONCENTER_API_KEY ?? "";
  const network = process.env.TON_NETWORK === "testnet" ? "testnet" : "mainnet";
  if (!walletAddress) return Response.json({ error: "PROJECT_WALLET_ADDRESS not set" }, { status: 500 });

  const txs = await fetchIncomingTransactions(walletAddress, apiKey, network);

  let credited = 0;
  for (const tx of txs) {
    if (!tx.in_msg?.value) continue;
    const memo = extractMemo(tx);
    if (!memo) continue;

    const { data: user } = await supabaseAdmin
      .from("users")
      .select("id, real_balance_nanoton")
      .eq("deposit_memo", memo.trim())
      .maybeSingle();
    if (!user) continue;

    // Skip if we've already recorded this exact transaction.
    const { data: existing } = await supabaseAdmin
      .from("transactions")
      .select("id")
      .eq("tx_hash", tx.hash)
      .maybeSingle();
    if (existing) continue;

    const amountNanoton = BigInt(tx.in_msg.value);
    const newBalance = BigInt(user.real_balance_nanoton) + amountNanoton;

    await supabaseAdmin.from("users").update({ real_balance_nanoton: newBalance.toString() }).eq("id", user.id);
    await supabaseAdmin.from("transactions").insert({
      user_id: user.id,
      type: "deposit",
      amount_nanoton: amountNanoton.toString(),
      tx_hash: tx.hash,
      status: "confirmed"
    });

    credited++;
  }

  return Response.json({ scanned: txs.length, credited });
}
