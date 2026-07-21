"use client";

import { getInitData } from "./telegramClient";

async function request(path: string, options: RequestInit = {}) {
  const res = await fetch(path, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      "X-Telegram-Init-Data": getInitData(),
      ...(options.headers ?? {})
    }
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(body.error ?? `request failed: ${res.status}`);
  }
  return body;
}

export const api = {
  authTelegram: () => request("/api/auth/telegram", { method: "POST" }),
  connectWallet: (address: string) =>
    request("/api/wallet/connect", { method: "POST", body: JSON.stringify({ address }) }),
  withdraw: (amountTon: number) =>
    request("/api/wallet/withdraw", { method: "POST", body: JSON.stringify({ amountTon }) }),
  findMatch: (mode: "practice" | "real", stake: number) =>
    request("/api/match/find", { method: "POST", body: JSON.stringify({ mode, stake }) }),
  pollMatch: () => request("/api/match/find", { method: "GET" }),
  getMatch: (id: string) => request(`/api/match/${id}`, { method: "GET" }),
  bet: (id: string, action: string, amount?: number) =>
    request(`/api/match/${id}/bet`, { method: "POST", body: JSON.stringify({ action, amount }) }),
  submitLadder: (id: string, rows: number[]) =>
    request(`/api/match/${id}/ladder`, { method: "POST", body: JSON.stringify({ rows }) }),
  completeTutorial: () => request("/api/tutorial/complete", { method: "POST" })
};
