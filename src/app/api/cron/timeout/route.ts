import { NextRequest } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { resolveMatch } from "@/lib/matchResolution";

export const runtime = "nodejs";

/**
 * GET /api/cron/timeout?secret=CRON_SECRET
 *
 * Configure this as a cron-job.org job hitting this URL every 10-15
 * seconds. It resolves any match whose drawing_deadline has passed but
 * that hasn't been resolved yet (covers the case where one or both
 * players never submit their ladder — missing rungs are simply treated
 * as none added, per resolveMatch/mergeRungs).
 */
export async function GET(req: NextRequest) {
  const secret = req.nextUrl.searchParams.get("secret") ?? req.headers.get("x-cron-secret");
  if (secret !== process.env.CRON_SECRET) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  const { data: overdue, error } = await supabaseAdmin
    .from("matches")
    .select("id")
    .eq("status", "drawing")
    .lt("drawing_deadline", new Date().toISOString());

  if (error) return Response.json({ error: error.message }, { status: 500 });

  const results = [];
  for (const m of overdue ?? []) {
    try {
      await resolveMatch(m.id);
      results.push({ id: m.id, status: "resolved" });
    } catch (e: any) {
      results.push({ id: m.id, status: "error", message: e.message });
    }
  }

  return Response.json({ processed: results.length, results });
}
