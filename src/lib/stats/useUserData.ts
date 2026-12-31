"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { fetchMyPublicProfile, syncPublicProfile } from "@/lib/friends/api";
import { resetPasswordRedirectUrl } from "@/lib/auth/password";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase/client";
import { loadLocal, saveLocal } from "./local";
import {
  loadUserData,
  loadUserDataLocal,
  saveUserData,
  seedRemoteIfMissing,
  STATS_UPDATED_EVENT,
} from "./store";
import { EXCLUSIVE_BONE_COSTS } from "@/lib/bones/config";
import { ownsExclusiveDog } from "@/lib/bones/ownership";
import type { ExclusiveDogId } from "@/lib/theme/dogs";
import { coerceProfile } from "./profile";
import type { Profile, UserData } from "./types";
import { clearUnscopedUserStorage } from "@/lib/auth/clearUserStorage";
import { stashGuestProgress } from "@/lib/auth/guestProgress";
import { setStorageScopeUserId } from "@/lib/auth/storageScope";
import { turnOffDevicePush } from "@/lib/push/device";
import {
  applyWallet,
  feedPupRemote,
  purchaseExclusiveDogRemote,
  walletFromRow,
} from "./remote";
import { onAppResume } from "@/lib/hooks/onAppResume";
import {
  feedPupState,
  normalizePup,
  pupDayKey,
  pupStatus,
  PUP_FEED_COST,
} from "@/lib/pup/hunger";

/**
 * Adopt the canonical public @username onto local/cloud user_data.
 * Dog skin stays whatever mergeUserData already picked from user_data.
 */
async function reconcileProfileFromCloud(
  data: UserData,
  userId: string,
  email?: string | null,
): Promise<UserData> {
  const pub = await fetchMyPublicProfile(userId);
  if (!pub?.username) return data;

  const next = coerceProfile(
    {
      username: pub.username,
      dogId: data.profile.dogId,
    },
    data,
    email,
  );

  if (next.username === data.profile.username) return data;
  return { ...data, profile: next };
}

export type AuthUser = { id: string; email: string | null };

export type FeedPupResult =
  | { ok: true }
  | { ok: false; reason: "full" | "bones" | "offline" | "busy" };

export type UseUserData = {
  data: UserData | null;
  user: AuthUser | null;
  loading: boolean;
  authConfigured: boolean;
  refresh: () => Promise<void>;
  updateProfile: (next: Partial<Profile>) => Promise<void>;
  purchaseExclusiveDog: (
    dogId: ExclusiveDogId,
  ) => Promise<{ ok: boolean; error?: string }>;
  /** Spend PUP_FEED_COST bones to move the hunger needle one notch toward Full. */
  feedPup: () => Promise<FeedPupResult>;
  signInWithPassword: (
    email: string,
    password: string,
  ) => Promise<{ ok: boolean; error?: string }>;
  signUp: (
    email: string,
    password: string,
  ) => Promise<{ ok: boolean; error?: string; needsConfirmation?: boolean }>;
  resetPassword: (email: string) => Promise<{ ok: boolean; error?: string }>;
  updatePassword: (password: string) => Promise<{ ok: boolean; error?: string }>;
  signOut: () => Promise<void>;
};

export function useUserData(): UseUserData {
  const [data, setData] = useState<UserData | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const dataRef = useRef<UserData | null>(null);
  const userRef = useRef<AuthUser | null>(null);
  // Account whose cloud data is loaded (or loading). Supabase re-emits
  // SIGNED_IN every time the tab becomes visible; only a new account should
  // trigger the full load + reconcile + save.
  const loadedUidRef = useRef<string | null>(null);

  const setDataBoth = useCallback((next: UserData) => {
    dataRef.current = next;
    setData(next);
  }, []);

  const withOwnerProfile = useCallback(
    (data: UserData, email?: string | null): UserData => ({
      ...data,
      profile: coerceProfile(data.profile, data, email ?? userRef.current?.email),
    }),
    [],
  );

  const refresh = useCallback(async () => {
    const d = await loadUserData();
    setDataBoth(d);
  }, [setDataBoth]);

  useEffect(() => {
    let active = true;

    async function init() {
      let authUser: { id: string; email: string | null } | null = null;
      try {
        const sb = getSupabase();
        if (sb) {
          const { data: sessionData } = await sb.auth.getSession();
          const u = sessionData.session?.user;
          authUser = u ? { id: u.id, email: u.email ?? null } : null;
          userRef.current = authUser;
          if (authUser?.id) setStorageScopeUserId(authUser.id);
          if (authUser) loadedUidRef.current = authUser.id;
          if (active) setUser(authUser);
        }
        let d = withOwnerProfile(await loadUserData(), authUser?.email);
        if (authUser) {
          d = withOwnerProfile(
            await reconcileProfileFromCloud(d, authUser.id, authUser.email),
            authUser.email,
          );
        }
        if (active) setDataBoth(d);
        if (authUser && active) void seedRemoteIfMissing();
        if (authUser && active) {
          // Push reconciled dog/username to the public profile so friends see
          // the same pup across devices — never the other way around first.
          const synced = await syncPublicProfile(authUser.id, d.profile);
          const next = {
            ...d,
            profile: {
              ...d.profile,
              username: synced.username ?? d.profile.username,
            },
          };
          if (active) setDataBoth(next);
          await saveUserData(next, { remoteFresh: true });
        }
      } catch (err) {
        console.warn("[stats] init failed, using local data:", err);
        if (active) setDataBoth(loadLocal());
      } finally {
        if (active) setLoading(false);
      }
    }

    void init();

    const sb = getSupabase();
    const sub = sb?.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      const u = session?.user;
      const authUser = u ? { id: u.id, email: u.email ?? null } : null;
      // iOS Safari often emits INITIAL_SESSION with no user before the
      // persisted session hydrates. Do not treat that as signed-out.
      if (authUser) {
        userRef.current = authUser;
        setStorageScopeUserId(authUser.id);
        setUser(authUser);
      } else if (event === "SIGNED_OUT") {
        // Also ends here when the session expired or another tab signed out.
        void turnOffDevicePush(userRef.current?.id ?? null);
        loadedUidRef.current = null;
        userRef.current = null;
        setStorageScopeUserId(null);
        setUser(null);
      }

      // Never await heavy I/O in the auth listener — it can block updateUser().
      void (async () => {
        try {
          if (event === "SIGNED_OUT") {
            setStorageScopeUserId(null);
            clearUnscopedUserStorage();
            if (active) {
              setDataBoth(loadLocal());
              setLoading(false);
            }
            return;
          }
          if (!u) return;
          if (event === "PASSWORD_RECOVERY" || event === "USER_UPDATED") {
            return;
          }
          // Same account as already loaded: a tab-visible SIGNED_IN, an
          // INITIAL_SESSION racing init(), or a TOKEN_REFRESHED. Nothing new.
          if (loadedUidRef.current === u.id) return;
          loadedUidRef.current = u.id;
          // Switch to this account's scoped cache. Guest progress is set
          // aside, not mixed in: loadUserData decides whether this account
          // gets it (see guestProgress).
          if (event === "SIGNED_IN" && active) {
            setStorageScopeUserId(u.id);
            stashGuestProgress(u.id);
            setLoading(true);
            dataRef.current = null;
            setData(null);
          }
          let d = withOwnerProfile(await loadUserData(), u.email ?? null);
          d = withOwnerProfile(
            await reconcileProfileFromCloud(d, u.id, u.email ?? null),
            u.email ?? null,
          );
          if (!active) return;
          setDataBoth(d);
          const synced = await syncPublicProfile(u.id, d.profile);
          const merged = {
            ...d,
            profile: {
              ...d.profile,
              username: synced.username ?? d.profile.username,
            },
          };
          if (active) setDataBoth(merged);
          void saveUserData(merged, { remoteFresh: true });
        } catch {
          if (active) setDataBoth(loadLocal());
        } finally {
          if (active) setLoading(false);
        }
      })();
    });

    // Pick up other devices' progress when the app comes back (throttled).
    const stopResume = onAppResume(() => void refresh());
    // A save on this device already merged the cloud copy into local storage.
    const onStats = () => {
      if (active) setDataBoth(loadUserDataLocal());
    };
    window.addEventListener(STATS_UPDATED_EVENT, onStats);

    return () => {
      active = false;
      sub?.data.subscription.unsubscribe();
      stopResume();
      window.removeEventListener(STATS_UPDATED_EVENT, onStats);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const uid = user?.id;
    if (!uid || !isSupabaseConfigured) return;
    const sb = getSupabase();
    if (!sb) return;
    // Bones, owned dogs and the pup's bowl can change on another device (or
    // server-side). The change already carries the row, so apply those fields
    // from it instead of downloading the whole save again: every save from
    // this device echoes back here too.
    const channel = sb
      .channel(`user-data-wallet-${uid}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "user_data",
          filter: `user_id=eq.${uid}`,
        },
        (payload) => {
          const row = (payload.new ?? {}) as { data?: unknown };
          const current = dataRef.current;
          if (!current || !row.data || typeof row.data !== "object") return;
          const wallet = walletFromRow(row.data);
          const pup = normalizePup((row.data as { pup?: unknown }).pup);
          let next = current;
          if (wallet) next = applyWallet(next, wallet);
          if (pup) next = { ...next, pup };
          if (next === current) return;
          setDataBoth(next);
          saveLocal(next);
        },
      )
      .subscribe();
    return () => {
      void sb.removeChannel(channel);
    };
  }, [user?.id, setDataBoth]);

  const updateProfile = useCallback(
    async (next: Partial<Profile>) => {
      const current = dataRef.current ?? (await loadUserData());
      let merged: UserData = {
        ...current,
        profile: coerceProfile(
          { ...current.profile, ...next },
          { ...current, profile: { ...current.profile, ...next } },
          userRef.current?.email,
        ),
        // Stamp so other devices take this customization on merge.
        profileUpdatedAt: Date.now(),
      };
      setDataBoth(merged);
      await saveUserData(merged);
      const uid = (await getSupabase()?.auth.getSession())?.data.session?.user?.id;
      if (uid) {
        const synced = await syncPublicProfile(uid, merged.profile);
        if (synced.username && synced.username !== merged.profile.username) {
          merged = {
            ...merged,
            profile: { ...merged.profile, username: synced.username },
          };
          setDataBoth(merged);
          await saveUserData(merged);
        }
      }
    },
    [setDataBoth],
  );

  const purchaseExclusiveDog = useCallback(
    async (dogId: ExclusiveDogId) => {
      const sb = getSupabase();
      const uid = (await sb?.auth.getSession())?.data.session?.user?.id;

      // Signed-in: charge on the central wallet (source of truth).
      if (uid) {
        const result = await purchaseExclusiveDogRemote(dogId);
        if (!result) {
          return {
            ok: false,
            error: "Could not reach the shop. Try again in a moment.",
          };
        }
        let current = await loadUserData();
        current = applyWallet(current, result.wallet);
        if (!result.ok) {
          setDataBoth(current);
          await saveUserData(current);
          return { ok: false, error: result.error ?? "Need more bones." };
        }
        let merged: UserData = {
          ...current,
          profile: coerceProfile(
            { ...current.profile, dogId },
            current,
            userRef.current?.email,
          ),
          profileUpdatedAt: Date.now(),
        };
        setDataBoth(merged);
        await saveUserData(merged);
        const synced = await syncPublicProfile(uid, merged.profile);
        if (synced.username && synced.username !== merged.profile.username) {
          merged = {
            ...merged,
            profile: { ...merged.profile, username: synced.username },
          };
          setDataBoth(merged);
          await saveUserData(merged);
        }
        return { ok: true };
      }

      // Signed-out: local-only shop.
      const current = dataRef.current ?? (await loadUserData());
      const cost = EXCLUSIVE_BONE_COSTS[dogId];
      if ((current.bones ?? 0) < cost) {
        return { ok: false, error: "Need more bones." };
      }
      const owned = current.ownedExclusiveDogs ?? [];
      const alreadyOwned = ownsExclusiveDog(dogId, current);
      const nextOwned = alreadyOwned ? owned : [...owned, dogId];
      const nextBones = alreadyOwned ? current.bones : current.bones - cost;
      const merged: UserData = {
        ...current,
        bones: nextBones,
        bonesUpdatedAt: alreadyOwned ? current.bonesUpdatedAt : Date.now(),
        ownedExclusiveDogs: nextOwned,
        profile: coerceProfile(
          { ...current.profile, dogId },
          {
            ...current,
            bones: nextBones,
            ownedExclusiveDogs: nextOwned,
          },
          userRef.current?.email,
        ),
        profileUpdatedAt: Date.now(),
      };
      setDataBoth(merged);
      await saveUserData(merged);
      return { ok: true };
    },
    [setDataBoth],
  );

  const feedingRef = useRef(false);

  const feedPup = useCallback(async (): Promise<FeedPupResult> => {
    const current = dataRef.current;
    if (!current || feedingRef.current) return { ok: false, reason: "busy" };
    if (pupStatus(current.pup).full) return { ok: false, reason: "full" };
    if ((current.bones ?? 0) < PUP_FEED_COST) return { ok: false, reason: "bones" };

    feedingRef.current = true;
    try {
      // Move the needle and the balance right away; the server confirms below.
      const now = Date.now();
      const optimistic: UserData = {
        ...current,
        bones: current.bones - PUP_FEED_COST,
        bonesUpdatedAt: now,
        pup: feedPupState(current.pup, now),
      };
      setDataBoth(optimistic);

      const sb = getSupabase();
      const uid = (await sb?.auth.getSession())?.data.session?.user?.id;

      // Signed-out: local-only bowl.
      if (!uid) {
        await saveUserData(optimistic);
        return { ok: true };
      }

      // Signed-in: the server wallet pays (ledger kind "feed").
      const result = await feedPupRemote(pupDayKey(now));
      const latest = dataRef.current ?? optimistic;
      if (!result) {
        setDataBoth({
          ...latest,
          bones: current.bones,
          bonesUpdatedAt: current.bonesUpdatedAt,
          pup: current.pup,
        });
        return { ok: false, reason: "offline" };
      }
      const next = applyWallet(
        { ...latest, pup: result.pup ?? (result.ok ? optimistic.pup : current.pup) },
        result.wallet,
      );
      setDataBoth(next);
      saveLocal(next);
      if (result.ok) return { ok: true };
      if (result.reason === "full" || result.reason === "bones") {
        return { ok: false, reason: result.reason };
      }
      return { ok: false, reason: "offline" };
    } finally {
      feedingRef.current = false;
    }
  }, [setDataBoth]);

  const signInWithPassword = useCallback(async (email: string, password: string) => {
    const sb = getSupabase();
    if (!sb) return { ok: false, error: "Sign-in is not configured." };
    const clean = email.trim();
    if (!clean) return { ok: false, error: "Enter your email." };
    if (!password) return { ok: false, error: "Enter your password." };
    const { error } = await sb.auth.signInWithPassword({ email: clean, password });
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  }, []);

  const signUp = useCallback(async (email: string, password: string) => {
    const sb = getSupabase();
    if (!sb) return { ok: false, error: "Sign-in is not configured." };
    const clean = email.trim();
    if (!clean) return { ok: false, error: "Enter your email." };
    if (password.length < 6) {
      return { ok: false, error: "Password must be at least 6 characters." };
    }
    const { data, error } = await sb.auth.signUp({ email: clean, password });
    if (error) return { ok: false, error: error.message };
    if (data.session) return { ok: true };
    return {
      ok: true,
      needsConfirmation: true,
    };
  }, []);

  const resetPassword = useCallback(async (email: string) => {
    const sb = getSupabase();
    if (!sb) return { ok: false, error: "Sign-in is not configured." };
    const clean = email.trim();
    if (!clean) return { ok: false, error: "Enter your email." };
    const { error } = await sb.auth.resetPasswordForEmail(clean, {
      redirectTo: resetPasswordRedirectUrl(),
    });
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  }, []);

  const updatePassword = useCallback(async (password: string) => {
    const { completePasswordReset } = await import("@/lib/auth/password");
    return completePasswordReset(password);
  }, []);

  const signOut = useCallback(async () => {
    const sb = getSupabase();
    // First, while the session can still prove whose device this is.
    await turnOffDevicePush(userRef.current?.id ?? null);
    setStorageScopeUserId(null);
    clearUnscopedUserStorage();
    if (sb) await sb.auth.signOut();
    setUser(null);
    await refresh();
  }, [refresh]);

  return {
    data,
    user,
    loading,
    authConfigured: isSupabaseConfigured,
    refresh,
    updateProfile,
    purchaseExclusiveDog,
    feedPup,
    signInWithPassword,
    signUp,
    resetPassword,
    updatePassword,
    signOut,
  };
}
