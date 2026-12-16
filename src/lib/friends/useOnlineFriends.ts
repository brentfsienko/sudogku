"use client";

import { useEffect, useState } from "react";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase/client";

/** Realtime caps channels per client; keep well under it. */
const MAX_WATCHED_FRIENDS = 80;

function onlineTopic(userId: string) {
  return `sudogku-online:${userId}`;
}

/**
 * Tracks which friends are online using Supabase Realtime Presence.
 *
 * Each player announces themselves on their own channel, and listens only on
 * their friends' channels. (One shared channel sent every player's comings
 * and goings to every other player, so traffic grew with players squared.)
 *
 * A friend counts as online only when their channel holds a presence whose
 * key and tracked user_id both equal their id.
 */
export function useOnlineFriends(
  myUserId: string | null,
  friendIds: string[],
): Set<string> {
  const [onlineIds, setOnlineIds] = useState<Set<string>>(new Set());

  // Announce myself on my own channel.
  useEffect(() => {
    if (!myUserId || !isSupabaseConfigured) return;
    const supabase = getSupabase();
    if (!supabase) return;

    const channel = supabase.channel(onlineTopic(myUserId), {
      config: { presence: { key: myUserId, enabled: true } },
    });
    channel.subscribe(async (status) => {
      if (status === "SUBSCRIBED") {
        await channel.track({ user_id: myUserId, online_at: Date.now() });
      }
    });
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [myUserId]);

  // Listen on each friend's channel (without tracking there).
  const watchKey = [...new Set(friendIds)]
    .filter((id) => id && id !== myUserId)
    .sort()
    .slice(0, MAX_WATCHED_FRIENDS)
    .join(",");

  useEffect(() => {
    const ids = watchKey ? watchKey.split(",") : [];
    // Nothing to watch. (The previous run's cleanup already cleared greens.)
    if (!myUserId || !isSupabaseConfigured || ids.length === 0) return;
    const supabase = getSupabase();
    if (!supabase) return;

    const online = new Set<string>();
    const emptyTimers = new Map<string, ReturnType<typeof setTimeout>>();
    const publish = () => setOnlineIds(new Set(online));

    const channels = ids.map((friendId) => {
      const channel = supabase.channel(onlineTopic(friendId));
      channel
        .on("presence", { event: "sync" }, () => {
          const metas = channel.presenceState<{ user_id: string }>()[friendId] ?? [];
          const isOnline = metas.some((m) => m.user_id === friendId);
          const pending = emptyTimers.get(friendId);
          if (pending) {
            clearTimeout(pending);
            emptyTimers.delete(friendId);
          }
          if (isOnline) {
            if (!online.has(friendId)) {
              online.add(friendId);
              publish();
            }
            return;
          }
          if (!online.has(friendId)) return;
          // Reconnects briefly report nobody home; wait before dropping greens.
          emptyTimers.set(
            friendId,
            setTimeout(() => {
              emptyTimers.delete(friendId);
              online.delete(friendId);
              publish();
            }, 450),
          );
        })
        .subscribe();
      return channel;
    });

    return () => {
      for (const t of emptyTimers.values()) clearTimeout(t);
      for (const channel of channels) void supabase.removeChannel(channel);
      setOnlineIds(new Set());
    };
  }, [myUserId, watchKey]);

  return onlineIds;
}
