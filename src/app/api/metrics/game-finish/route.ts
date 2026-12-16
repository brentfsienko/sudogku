import { NextResponse } from "next/server";
import { track } from "@vercel/analytics/server";
import { GAME_MODES, metricUserId } from "../shared";
import { parseBoardSize } from "@/lib/sudoku/geometry";

type Body = {
  userId?: string;
  mode?: string;
  solved?: boolean;
  difficulty?: string;
  /** Board size: 4, 6 or 9 (missing from builds before sizes = 9). */
  size?: number;
  elapsedSeconds?: number;
  mistakes?: number;
};

/**
 * Logs a game-finish event for Vercel Runtime Logs (Hobby-compatible).
 * Also best-effort tracks via Web Analytics custom events (Pro dashboard only).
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
  const solved = Boolean(body.solved);
  const difficulty = String(body.difficulty ?? "unknown").slice(0, 32);
  const size = parseBoardSize(body.size);
  const elapsedSeconds = Math.max(
    0,
    Math.floor(Number(body.elapsedSeconds) || 0),
  );
  const mistakes = Math.max(0, Math.floor(Number(body.mistakes) || 0));

  const payload = {
    event: "game_finish",
    userId,
    mode,
    solved,
    difficulty,
    size,
    elapsedSeconds,
    mistakes,
  };

  // Searchable in Vercel → Project → Logs (all plans, including Hobby).
  console.log("[metric] game_finish", JSON.stringify(payload));

  // Custom events only appear in the Analytics UI on Pro+. Safe no-op on Hobby.
  try {
    await track("GameFinish", {
      userId,
      mode,
      size,
    });
  } catch {
    // Ignore Analytics failures.
  }

  return NextResponse.json({ ok: true });
}
