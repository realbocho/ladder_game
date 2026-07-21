"use client";

// Thin wrapper around window.Telegram.WebApp, loaded via the script tag
// in layout.tsx. Safe to call from client components; returns sensible
// fallbacks when running outside Telegram (e.g. local dev in a browser).
export function getTelegramWebApp(): any | null {
  if (typeof window === "undefined") return null;
  return (window as any).Telegram?.WebApp ?? null;
}

export function getInitData(): string {
  const wa = getTelegramWebApp();
  return wa?.initData ?? "";
}

export function initTelegramApp() {
  const wa = getTelegramWebApp();
  if (!wa) return;
  wa.ready();
  wa.expand();
}
