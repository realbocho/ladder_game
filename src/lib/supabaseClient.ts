"use client";

import { createClient } from "@supabase/supabase-js";

// Client-side Supabase instance, used only for realtime subscriptions
// and read-only queries permitted by RLS. All writes go through the
// server API routes (src/app/api/**), which use supabaseAdmin instead.
export const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);
