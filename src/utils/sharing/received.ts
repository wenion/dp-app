import type { SupabaseClient } from "@supabase/supabase-js";

import {
  getPeople,
  SHARED_SESSION_COLUMNS,
  toSessionSummary,
  type SharedSessionRow,
} from "./server";

type ShareRow = {
  id: string;
  owner_id: string;
  session_id: string | null;
  group_id: string | null;
  created_at: string;
};

const SHARE_COLUMNS =
  "id, owner_id, session_id, group_id, created_at";

/**
 * Turn the shares someone has received into display rows:
 * one row per shared session or shared group, with the sessions inside.
 */
async function buildReceived(admin: SupabaseClient, shares: ShareRow[]) {
  const sessionIds = shares.flatMap((s) => (s.session_id ? [s.session_id] : []));
  const groupIds = shares.flatMap((s) => (s.group_id ? [s.group_id] : []));

  const [directSessions, groups, groupSessions, people] = await Promise.all([
    sessionIds.length
      ? admin.from("sessions").select(SHARED_SESSION_COLUMNS).in("client_id", sessionIds)
      : Promise.resolve({ data: [] as SharedSessionRow[] }),
    groupIds.length
      ? admin.from("session_groups").select("id, name").in("id", groupIds)
      : Promise.resolve({ data: [] as { id: string; name: string }[] }),
    groupIds.length
      ? admin
          .from("sessions")
          .select(SHARED_SESSION_COLUMNS)
          .in("group_id", groupIds)
          .order("started_at", { ascending: true })
      : Promise.resolve({ data: [] as SharedSessionRow[] }),
    getPeople(admin, shares.map((s) => s.owner_id)),
  ]);

  const sessionById = new Map(
    ((directSessions.data ?? []) as SharedSessionRow[]).map((s) => [s.client_id, s]),
  );
  const groupById = new Map((groups.data ?? []).map((g) => [g.id, g]));

  return shares.map((share) => {
    const isGroup = Boolean(share.group_id);

    const rows: SharedSessionRow[] = isGroup
      ? ((groupSessions.data ?? []) as SharedSessionRow[]).filter(
          (s) => s.group_id === share.group_id,
        )
      : [sessionById.get(share.session_id!)].filter(
          (s): s is SharedSessionRow => Boolean(s),
        );

    return {
      id: share.id,
      type: isGroup ? ("group" as const) : ("session" as const),
      name: isGroup
        ? groupById.get(share.group_id!)?.name ?? "Untitled group"
        : rows[0]?.name ?? "Untitled session",
      owner: people.get(share.owner_id) ?? {
        id: share.owner_id,
        email: null,
        fullName: null,
        avatarUrl: null,
      },
      sessionCount: rows.length,
      eventCount: rows.reduce((sum, r) => sum + (r.event_count ?? 0), 0),
      sharedAt: share.created_at,
      sessions: rows.map(toSessionSummary),
    };
  });
}

/** Everything shared with this user, newest first. */
export async function listReceived(admin: SupabaseClient, userId: string) {
  const { data, error } = await admin
    .from("session_shares")
    .select(SHARE_COLUMNS)
    .eq("recipient_id", userId)
    .order("created_at", { ascending: false });

  if (error) throw error;

  return buildReceived(admin, (data ?? []) as ShareRow[]);
}

/** One share received by this user, or null. */
export async function getReceived(
  admin: SupabaseClient,
  userId: string,
  shareId: string,
) {
  const { data, error } = await admin
    .from("session_shares")
    .select(SHARE_COLUMNS)
    .eq("id", shareId)
    .eq("recipient_id", userId)
    .maybeSingle();

  if (error) throw error;
  if (!data) return null;

  const [item] = await buildReceived(admin, [data as ShareRow]);
  return item;
}
