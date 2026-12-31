import type { SupabaseClient } from "@supabase/supabase-js";
import { NextRequest, NextResponse } from "next/server";
import webpush from "web-push";
import { isValidRoomCode } from "@/lib/game/room";
import type { PushEvent, PushMessage } from "@/lib/push/types";
import { adminClient, playerClient, requestPlayer } from "../shared";

export const runtime = "nodejs";

/** How long after creating a request or invite its sender may announce it. */
const FRESH_MS = 5 * 60_000;

function configureWebPush() {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";
  const privateKey = process.env.VAPID_PRIVATE_KEY ?? "";
  const email = process.env.VAPID_EMAIL ?? "mailto:hello@sudogku.com";
  if (!publicKey || !privateKey) return false;
  webpush.setVapidDetails(email, publicKey, privateKey);
  return true;
}

type SubscriptionRow = {
  endpoint: string;
  p256dh: string;
  auth: string;
};

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

function parseEvent(raw: unknown): PushEvent | null {
  if (!raw || typeof raw !== "object") return null;
  const { kind, toUserId, roomCode } = raw as Record<string, unknown>;
  if (typeof toUserId !== "string" || !UUID.test(toUserId)) return null;
  if (kind === "friend-request") return { kind, toUserId };
  if (
    kind === "game-invite" &&
    typeof roomCode === "string" &&
    isValidRoomCode(roomCode)
  ) {
    return { kind, toUserId, roomCode };
  }
  return null;
}

/**
 * The message for an event, written here from the matching database row. Null
 * when the sender has no such fresh, pending request or invite. The database
 * only lets friends invite each other, so that rule holds here too.
 */
async function buildMessage(
  sb: SupabaseClient,
  fromUserId: string,
  event: PushEvent,
): Promise<(PushMessage & { rowId: string }) | null> {
  const since = new Date(Date.now() - FRESH_MS).toISOString();

  if (event.kind === "friend-request") {
    const { data, error } = await sb
      .from("friend_requests")
      .select("id")
      .eq("from_user_id", fromUserId)
      .eq("to_user_id", event.toUserId)
      .eq("status", "pending")
      .gte("created_at", since)
      .limit(1);
    if (error) throw error;
    if (!data?.length) return null;
    return {
      rowId: String(data[0].id),
      title: "new friend request 🐾",
      body: "someone wants to be your friend on sudogku",
      url: "/",
      tag: `friend-request-${fromUserId}`,
    };
  }

  const [invite, host] = await Promise.all([
    sb
      .from("game_invites")
      .select("id, mode, difficulty")
      .eq("host_id", fromUserId)
      .eq("guest_id", event.toUserId)
      .eq("room_code", event.roomCode)
      .eq("status", "pending")
      .gte("created_at", since)
      .limit(1),
    sb
      .from("player_profiles")
      .select("username")
      .eq("user_id", fromUserId)
      .maybeSingle(),
  ]);
  if (invite.error) throw invite.error;
  if (!invite.data?.length) return null;
  const { id, mode, difficulty } = invite.data[0];
  const hostName = String(host.data?.username ?? "Someone");
  const params = new URLSearchParams({
    confirm: "1",
    from: hostName,
    m: String(mode),
    d: String(difficulty),
  });
  return {
    rowId: String(id),
    title: `game invite from ${hostName} 🎮`,
    body: `${hostName} invited you to a ${mode === "coop" ? "co-op" : "head-to-head"} puzzle — tap to join!`,
    url: `/game/${event.roomCode}?${params}`,
    tag: `game-invite-${event.roomCode}`,
  };
}

/**
 * Requests and invites already announced, so repeating the call doesn't ping
 * again. Per server instance, which is enough to stop a simple loop.
 */
const announced = new Set<string>();

function claimAnnouncement(rowId: string): boolean {
  if (announced.has(rowId)) return false;
  if (announced.size >= 1000) announced.clear();
  announced.add(rowId);
  return true;
}

/**
 * Tell a player's devices about a friend request or game invite the signed-in
 * caller just created. Callers only name the event: who it's from, the words
 * and the link all come from the database.
 */
export async function POST(request: NextRequest) {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const event = parseEvent(raw);
  if (!event) {
    return NextResponse.json({ error: "Invalid notification" }, { status: 400 });
  }

  const sender = await requestPlayer(request);
  if (!sender) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!configureWebPush()) {
    console.error("push/send: VAPID keys not configured");
    return NextResponse.json({ ok: true }); // Soft-fail — don't break callers
  }

  let message: Awaited<ReturnType<typeof buildMessage>>;
  try {
    message = await buildMessage(playerClient(sender.accessToken), sender.id, event);
  } catch (err) {
    console.error("push/send lookup:", err);
    return NextResponse.json({ error: "Lookup failed" }, { status: 500 });
  }
  if (!message) {
    return NextResponse.json({ error: "Nothing to announce" }, { status: 403 });
  }

  const { rowId, ...content } = message;
  if (!claimAnnouncement(rowId)) return NextResponse.json({ ok: true });

  // The recipient's devices are private to them, so this needs the service role.
  const sb = adminClient();
  const { data: subs, error } = await sb
    .from("push_subscriptions")
    .select("endpoint, p256dh, auth")
    .eq("user_id", event.toUserId);

  if (error) {
    console.error("push/send fetch subs:", error);
    return NextResponse.json({ ok: true }); // Still soft-fail
  }

  if (!subs?.length) return NextResponse.json({ ok: true });

  const payload = JSON.stringify(content);
  const staleEndpoints: string[] = [];

  await Promise.allSettled(
    (subs as SubscriptionRow[]).map(async (sub) => {
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          payload,
        );
      } catch (err) {
        const status = (err as { statusCode?: number }).statusCode;
        // 410 Gone / 404 Not Found = subscription is no longer valid
        if (status === 410 || status === 404) {
          staleEndpoints.push(sub.endpoint);
        } else {
          console.error("push/send sendNotification:", err);
        }
      }
    }),
  );

  // Clean up expired subscriptions
  if (staleEndpoints.length > 0) {
    await sb.from("push_subscriptions").delete().in("endpoint", staleEndpoints);
  }

  return NextResponse.json({ ok: true });
}
