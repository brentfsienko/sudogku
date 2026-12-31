import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { verifyAccessToken } from "../metrics/shared";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";

/** Service-role client: reads and writes past row-level security. */
export function adminClient(): SupabaseClient {
  const key =
    process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
  return createClient(url, key, { auth: { persistSession: false } });
}

/** Client that sees only what this player may see (row-level security applies). */
export function playerClient(accessToken: string): SupabaseClient {
  const key =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??
    "";
  return createClient(url, key, {
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** The signed-in player making this request, from their access token. */
export async function requestPlayer(
  request: Request,
): Promise<{ id: string; accessToken: string } | null> {
  const auth = request.headers.get("authorization") ?? "";
  if (!auth.startsWith("Bearer ")) return null;
  const accessToken = auth.slice(7);
  const user = await verifyAccessToken(accessToken);
  return user && { id: user.id, accessToken };
}
