import { NextRequest, NextResponse } from "next/server";
import { adminClient, requestPlayer } from "../shared";

export const runtime = "nodejs";

type SubscribeBody = {
  endpoint: string;
  p256dh: string;
  auth: string;
};

/** Notifications are only ever delivered to an https push service. */
function isPushEndpoint(endpoint: unknown): endpoint is string {
  return (
    typeof endpoint === "string" &&
    URL.canParse(endpoint) &&
    new URL(endpoint).protocol === "https:"
  );
}

/** Save this device's push subscription for the signed-in player. */
export async function POST(request: NextRequest) {
  let body: SubscribeBody;
  try {
    body = (await request.json()) as SubscribeBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const { endpoint, p256dh, auth } = body;
  if (!isPushEndpoint(endpoint) || !p256dh || !auth) {
    return NextResponse.json({ error: "Missing fields" }, { status: 400 });
  }

  const player = await requestPlayer(request);
  if (!player) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const sb = adminClient();
  const { error } = await sb.from("push_subscriptions").upsert(
    { user_id: player.id, endpoint, p256dh, auth },
    { onConflict: "endpoint" },
  );

  if (error) {
    console.error("push subscribe upsert:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}

type UnsubscribeBody = { endpoint: string };

/** Remove one of the signed-in player's own push subscriptions. */
export async function DELETE(request: NextRequest) {
  let body: UnsubscribeBody;
  try {
    body = (await request.json()) as UnsubscribeBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const { endpoint } = body;
  if (!endpoint) {
    return NextResponse.json({ error: "Missing endpoint" }, { status: 400 });
  }

  const player = await requestPlayer(request);
  if (!player) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const sb = adminClient();
  const { error } = await sb
    .from("push_subscriptions")
    .delete()
    .eq("user_id", player.id)
    .eq("endpoint", endpoint);

  if (error) {
    console.error("push unsubscribe:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
