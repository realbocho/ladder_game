import "server-only";
import crypto from "crypto";
import { NANOTON_PER_TON } from "./constants";

/**
 * Custodial TON ledger helpers.
 *
 * Design: rather than a per-hand on-chain escrow contract (a much
 * bigger project on its own), players deposit TON to a single project
 * wallet with a unique memo/comment tag, and the app credits their
 * internal `real_balance_nanoton` ledger once the deposit is confirmed
 * on-chain. Bets/payouts/house fees during a match are pure ledger
 * moves (fast, free, no per-hand gas). Withdrawals are paid out from
 * the project wallet to the player's connected TonConnect wallet
 * address via a real on-chain transfer.
 *
 * This mirrors how most Telegram/TON mini-app "casino" style games are
 * built. Before going live with real TON, confirm your project wallet
 * custody, AML/KYC, and licensing obligations with counsel — this file
 * only handles the mechanics.
 */

export function generateDepositMemo(userId: string): string {
  // Short, unique, human-typeable-if-needed tag embedded in the TON
  // transfer comment so incoming deposits can be matched to a user.
  return crypto.createHash("sha256").update(userId).digest("hex").slice(0, 12);
}

export function tonToNanoton(ton: number): bigint {
  return BigInt(Math.round(ton * NANOTON_PER_TON));
}

export function nanotonToTon(nanoton: bigint | number): number {
  return Number(nanoton) / NANOTON_PER_TON;
}

interface ToncenterTransaction {
  hash: string;
  in_msg?: {
    source: string;
    value: string;
    message?: string;
    decoded_body?: { text?: string };
  };
}

/**
 * Poll TonCenter for recent incoming transactions to the project
 * wallet. Called from /api/cron/check-deposits, which cron-job.org
 * hits on a schedule (e.g. every minute).
 */
export async function fetchIncomingTransactions(
  walletAddress: string,
  apiKey: string,
  network: "mainnet" | "testnet" = "mainnet",
  limit = 50
): Promise<ToncenterTransaction[]> {
  const base = network === "mainnet" ? "https://toncenter.com" : "https://testnet.toncenter.com";
  const url = `${base}/api/v2/getTransactions?address=${encodeURIComponent(
    walletAddress
  )}&limit=${limit}&archival=true`;

  const res = await fetch(url, {
    headers: apiKey ? { "X-API-Key": apiKey } : {}
  });
  if (!res.ok) {
    throw new Error(`TonCenter request failed: ${res.status} ${await res.text()}`);
  }
  const json = await res.json();
  return (json.result ?? []) as ToncenterTransaction[];
}

/**
 * Extract the memo/comment from a transaction, if any, so it can be
 * matched against a user's deposit_memo.
 */
export function extractMemo(tx: ToncenterTransaction): string | null {
  return tx.in_msg?.decoded_body?.text ?? tx.in_msg?.message ?? null;
}

/**
 * Send a withdrawal from the project custodial wallet to a player's
 * address. Uses @ton/ton + @ton/crypto with the mnemonic stored in
 * PROJECT_WALLET_MNEMONIC (server env var only — never expose this).
 * Called from /api/wallet/withdraw after the ledger balance has
 * already been debited.
 */
export async function sendTonWithdrawal(
  toAddress: string,
  amountNanoton: bigint,
  comment = "Ladder Duel withdrawal"
): Promise<{ txHash: string }> {
  const { TonClient, WalletContractV4, internal } = await import("@ton/ton");
  const { mnemonicToPrivateKey } = await import("@ton/crypto");

  const mnemonic = process.env.PROJECT_WALLET_MNEMONIC;
  if (!mnemonic) throw new Error("PROJECT_WALLET_MNEMONIC not configured");

  const network = process.env.TON_NETWORK === "testnet" ? "testnet" : "mainnet";
  const endpoint =
    network === "testnet"
      ? "https://testnet.toncenter.com/api/v2/jsonRPC"
      : "https://toncenter.com/api/v2/jsonRPC";

  const client = new TonClient({ endpoint, apiKey: process.env.TONCENTER_API_KEY });
  const key = await mnemonicToPrivateKey(mnemonic.split(" "));
  const wallet = WalletContractV4.create({ workchain: 0, publicKey: key.publicKey });
  const contract = client.open(wallet);

  const seqno = await contract.getSeqno();
  await contract.sendTransfer({
    seqno,
    secretKey: key.secretKey,
    messages: [
      internal({
        to: toAddress,
        value: amountNanoton,
        body: comment,
        bounce: false
      })
    ]
  });

  // TonCenter doesn't return the resulting hash synchronously from
  // sendTransfer; in production, poll getTransactions for the new
  // outgoing message keyed by seqno, or use a wallet library version
  // that returns the external message hash directly.
  return { txHash: `pending-seqno-${seqno}` };
}
