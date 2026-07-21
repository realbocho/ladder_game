import "server-only";
import { createClient } from "@supabase/supabase-js";

// Server-only Supabase client using the service role key. This bypasses
// RLS entirely, so it must NEVER be imported into any client component
// or exposed to the browser. Only import this from files under
// src/app/api/** (route handlers run on the server).
export const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  {
    auth: { persistSession: false }
  }
);
