import "server-only";
import { NextRequest } from "next/server";
import { validateTelegramInitData } from "./telegramAuth";
import { supabaseAdmin } from "./supabaseAdmin";
import { generateDepositMemo } from "./ton";

/**
 * Every authenticated API route calls this first. It expects the
 * client to send Telegram's `initData` string in the
 * `X-Telegram-Init-Data` header (the client reads it from
 * `window.Telegram.WebApp.initData`). On first contact it creates the
 * user's row.
 */
export async function requireUser(req: NextRequest) {
  const initData = req.headers.get("x-telegram-init-data");
  if (!initData) {
    throw new ApiError(401, "missing X-Telegram-Init-Data header");
  }

  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  if (!botToken) throw new ApiError(500, "server misconfigured: TELEGRAM_BOT_TOKEN not set");

  let tgUser;
  try {
    tgUser = validateTelegramInitData(initData, botToken);
  } catch (e: any) {
    throw new ApiError(401, e.message ?? "invalid initData");
  }

  const { data: existing, error: findErr } = await supabaseAdmin
    .from("users")
    .select("*")
    .eq("telegram_id", tgUser.id)
    .maybeSingle();

  if (findErr) throw new ApiError(500, findErr.message);
  if (existing) return existing;

  const { data: created, error: createErr } = await supabaseAdmin
    .from("users")
    .insert({
      telegram_id: tgUser.id,
      telegram_username: tgUser.username ?? null,
      first_name: tgUser.first_name ?? null
    })
    .select("*")
    .single();

  if (createErr) throw new ApiError(500, createErr.message);

  // Backfill deposit memo now that we have the row's UUID.
  const memo = generateDepositMemo(created.id);
  await supabaseAdmin.from("users").update({ deposit_memo: memo }).eq("id", created.id);
  created.deposit_memo = memo;

  return created;
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function jsonError(e: unknown) {
  const status = e instanceof ApiError ? e.status : 500;
  const message = e instanceof Error ? e.message : "unknown error";
  return Response.json({ error: message }, { status });
}
