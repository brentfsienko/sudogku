import { NextResponse } from "next/server";
import { track } from "@vercel/analytics/server";
import { GAME_MODES, metricUserId } from "../shared";
import { parseBoardSize } from "@/lib/sudoku/geometry";

type Body = {
  userId?: string;
  mode?: string;
  difficulty?: string;
  /** Board size: 4, 6 or 9 (missing from builds before sizes = 9). */
  size?: number;
};

/**
 * Logs a game-start event for Vercel Runtime Logs (Hobby-compatible).
 * Search `[metric] game_start`.
 */
export async function POST(request: Request) {
  let body: Body = {};
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const mode = String(body.mode ?? "");
  if (!GAME_MODES.has(mode)) {
    return NextResponse.json({ error: "Invalid mode" }, { status: 400 });
  }

  const userId = await metricUserId(request, body.userId);
  const difficulty = String(body.difficulty ?? "unknown").slice(0, 32);
  const size = parseBoardSize(body.size);

  const payload = {
    event: "game_start",
    userId,
    mode,
    difficulty,
    size,
  };

  console.log("[metric] game_start", JSON.stringify(payload));

  try {
    await track("GameStart", { userId, mode, size });
  } catch {
    // Ignore Analytics failures.
  }

  return NextResponse.json({ ok: true });
}
