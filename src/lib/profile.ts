"use client";

import { coerceProfile, randomUsername } from "@/lib/stats/profile";
import { flagNewUserCoachmark } from "@/lib/onboarding";
import type { Profile } from "@/lib/stats/types";
import { randomDogId, type DogId } from "@/lib/theme/dogs";
import { scopedKey } from "@/lib/auth/storageScope";
import { fetchMyPublicProfile } from "@/lib/friends/api";
import { loadLocal, saveLocal } from "@/lib/stats/local";
import { getSupabase } from "@/lib/supabase/client";

export type { Profile };

const KEY = "floof-sudoku-profile";

export function getProfile(): Profile {
  if (typeof window === "undefined") {
    return { username: randomUsername(), dogId: "golden" };
  }
  try {
    const raw = window.localStorage.getItem(scopedKey(KEY));
    if (raw) {
      return coerceProfile(JSON.parse(raw) as Partial<Profile> & { name?: string });
    }
  } catch {
    // fall through to create
  }
  // Brand-new user: no prior profile in storage. Flag them for the onboarding coachmark.
  flagNewUserCoachmark();
  const profile: Profile = { username: randomUsername(), dogId: randomDogId() };
  setProfile(profile);
  return profile;
}

export function setProfile(profile: Profile) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(scopedKey(KEY), JSON.stringify(coerceProfile(profile)));
  } catch {
    // ignore
  }
}

/**
 * The local profile with the signed-in user's name taken from the DB
 * (`player_profiles`), which is the source of truth after a rename — possibly
 * on another device. Updates the local cache when it was stale.
 */
export async function loadFreshProfile(): Promise<Profile> {
  const local = getProfile();
  try {
    const sb = getSupabase();
    const uid = (await sb?.auth.getSession())?.data.session?.user?.id;
    if (!uid) return local;
    const pub = await fetchMyPublicProfile(uid);
    if (!pub?.username || pub.username === local.username) return local;
    const data = loadLocal();
    // saveLocal also rewrites the profile cache getProfile() reads.
    saveLocal({ ...data, profile: { ...data.profile, username: pub.username } });
    return { ...local, username: pub.username };
  } catch {
    return local;
  }
}
