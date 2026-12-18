import type { SupabaseClient } from "@supabase/supabase-js";

import { isUuid } from "./server";

/**
 * How a user may see a session:
 * - "owner":  it's their own session (full access)
 * - "shared": someone shared it with them, directly or via its group (read-only)
 * - null:     no access
 */
export type SessionAccess = {
  level: "owner" | "shared";
  // The session owner's id, so callers can scope reads to the owner's data.
  ownerId: string;
} | null;

export async function getSessionAccess(
  admin: SupabaseClient,
  userId: string,
  clientId: string,
): Promise<SessionAccess> {
  // Guard before the id is used inside a filter string below.
  if (!isUuid(clientId)) return null;

  const { data: session, error } = await admin
    .from("sessions")
    .select("user_id, group_id")
    .eq("client_id", clientId)
    .maybeSingle();

  if (error || !session) return null;

  if (session.user_id === userId) {
    return { level: "owner", ownerId: session.user_id };
  }

  // Shared directly, or through the group the session is in.
  // owner_id must match the session's owner, so a share row can never
  // grant access to someone else's session.
  let shareQuery = admin
    .from("session_shares")
    .select("id")
    .eq("recipient_id", userId)
    .eq("owner_id", session.user_id);

  shareQuery = session.group_id
    ? shareQuery.or(
        `session_id.eq.${clientId},group_id.eq.${session.group_id}`,
      )
    : shareQuery.eq("session_id", clientId);

  const { data: shares, error: shareError } = await shareQuery.limit(1);

  if (shareError || !shares?.length) return null;

  return { level: "shared", ownerId: session.user_id };
}
