import { NextResponse } from "next/server";
import { getPSTDate } from "@/lib/daily/puzzle";
import { parseBoardSize } from "@/lib/sudoku/geometry";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey =
  process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;

const MAX_ROWS = 10000;

async function verifyAccessToken(token: string): Promise<string | null> {
  if (!url || !anonKey) return null;
  const res = await fetch(`${url}/auth/v1/user`, {
    headers: { Authorization: `Bearer ${token}`, apikey: anonKey },
    cache: "no-store",
  });
  if (!res.ok) return null;
  const json = (await res.json()) as { id?: string };
  return json.id ?? null;
}

/**
 * Today's solved daily times as summary stats, for the "where you land" curve.
 * daily_results is only readable per-user under RLS, so this reads with the
 * service key and returns aggregates only — never user ids or individual rows.
 *
 * GET /api/daily/distribution?date=YYYY-MM-DD&t=<my seconds>&size=4|6|9
 * The caller's own result (when signed in) is left out, so `betterThan` is
 * the share of *other* players who were slower.
 */
export async function GET(request: Request) {
  if (!url || !serviceKey) {
    return NextResponse.json({ error: "Not configured" }, { status: 501 });
  }

  const params = new URL(request.url).searchParams;
  const date = params.get("date") ?? "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > getPSTDate()) {
    return NextResponse.json({ error: "Invalid date" }, { status: 400 });
  }
  const size = parseBoardSize(params.get("size"));
  const mine = Number(params.get("t"));
  const hasMine = Number.isFinite(mine) && mine > 0;

  const auth = request.headers.get("authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : null;

  const query = new URLSearchParams({
    select: "user_id,elapsed_seconds",
    puzzle_date: `eq.${date}`,
    size: `eq.${size}`,
    solved: "eq.true",
    elapsed_seconds: "gt.0",
    limit: String(MAX_ROWS),
  });

  // Look up who's asking and read the times at the same time, then drop the
  // caller's own row in memory — one round trip instead of two in a row.
  const readTimes = (q: URLSearchParams) =>
    fetch(`${url}/rest/v1/daily_results?${q}`, {
      headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` },
      cache: "no-store",
    });
  const [userId, first] = await Promise.all([
    token ? verifyAccessToken(token) : Promise.resolve(null),
    readTimes(query),
  ]);
  let res = first;
  // Before the sizes migration there is no `size` column and every row is 9×9.
  if (!res.ok && res.status === 400 && size === 9) {
    query.delete("size");
    res = await readTimes(query);
  }
  if (!res.ok) {
    console.error("[daily/distribution] read failed", res.status, await res.text());
    return NextResponse.json({ error: "Read failed" }, { status: 502 });
  }

  const rows = (await res.json()) as Array<{
    user_id: string;
    elapsed_seconds: number;
  }>;
  const times = rows
    .filter((r) => !userId || r.user_id !== userId)
    .map((r) => Number(r.elapsed_seconds))
    .filter((t) => Number.isFinite(t) && t > 0);

  const count = times.length;
  const mean = count ? times.reduce((a, b) => a + b, 0) / count : 0;
  const sd = count
    ? Math.sqrt(times.reduce((a, t) => a + (t - mean) ** 2, 0) / count)
    : 0;
  // Lower time is better: you beat everyone who took longer; ties count half.
  const betterThan =
    hasMine && count
      ? times.reduce((a, t) => a + (t > mine ? 1 : t === mine ? 0.5 : 0), 0) /
        count
      : null;

  return NextResponse.json(
    {
      count,
      mean,
      sd,
      min: count ? Math.min(...times) : 0,
      max: count ? Math.max(...times) : 0,
      betterThan,
    },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
