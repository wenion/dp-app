import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";

import { createAdminClient } from "@/utils/supabase/admin";
import {
  getOwnedGroup,
  getPeople,
  getRequestUserId,
  isUuid,
  jsonError,
  ownsAllSessions,
  parseUuidList,
  readJson,
} from "@/utils/sharing/server";

type Target = { column: "session_id" | "group_id"; id: string };

/** Exactly one of sessionId / groupId, owned by the caller. */
async function resolveOwnedTarget(
  admin: SupabaseClient,
  userId: string,
  sessionId: unknown,
  groupId: unknown,
): Promise<Target | NextResponse> {
  const hasSession = sessionId !== undefined && sessionId !== null;
  const hasGroup = groupId !== undefined && groupId !== null;

  if (hasSession === hasGroup) {
    return jsonError("Provide exactly one of sessionId or groupId", 400);
  }

  if (hasSession) {
    if (!isUuid(sessionId) || !(await ownsAllSessions(admin, userId, [sessionId]))) {
      return jsonError("Session not found", 404);
    }
    return { column: "session_id", id: sessionId };
  }

  if (!isUuid(groupId) || !(await getOwnedGroup(admin, userId, groupId))) {
    return jsonError("Group not found", 404);
  }
  return { column: "group_id", id: groupId };
}

/** Everyone this session/group is shared with, with their profile. */
async function listShares(admin: SupabaseClient, userId: string, target: Target) {
  const { data, error } = await admin
    .from("session_shares")
    .select("id, recipient_id, created_at, last_opened_at")
    .eq("owner_id", userId)
    .eq(target.column, target.id)
    .order("created_at", { ascending: true });

  if (error) return jsonError(error.message, 500);

  const people = await getPeople(admin, (data ?? []).map((s) => s.recipient_id));

  return NextResponse.json({
    items: (data ?? []).map((s) => ({
      id: s.id,
      recipient: people.get(s.recipient_id) ?? {
        id: s.recipient_id,
        email: null,
        fullName: null,
        avatarUrl: null,
      },
      sharedAt: s.created_at,
      lastOpenedAt: s.last_opened_at,
    })),
  });
}

/**
 * Who is this shared with?  GET /api/shares?sessionId=… or ?groupId=…
 */
export async function GET(req: Request) {
  const userId = await getRequestUserId(req);
  if (userId instanceof NextResponse) return userId;

  const { searchParams } = new URL(req.url);
  const admin = createAdminClient();

  const target = await resolveOwnedTarget(
    admin,
    userId,
    searchParams.get("sessionId") ?? undefined,
    searchParams.get("groupId") ?? undefined,
  );
  if (target instanceof NextResponse) return target;

  return listShares(admin, userId, target);
}

/**
 * Share a session or group with one or more people.
 * Body: { sessionId?: string, groupId?: string, recipientIds: string[] }
 * Sharing again with someone who already has access is a no-op.
 * Returns the updated list of people it's shared with.
 */
export async function POST(req: Request) {
  const userId = await getRequestUserId(req);
  if (userId instanceof NextResponse) return userId;

  const body = await readJson<{
    sessionId?: unknown;
    groupId?: unknown;
    recipientIds?: unknown;
  }>(req);

  const recipientIds = parseUuidList(body?.recipientIds, 50);
  if (!recipientIds) {
    return jsonError("recipientIds must be a list of user ids", 400);
  }
  if (recipientIds.includes(userId)) {
    return jsonError("You can't share with yourself", 400);
  }

  const admin = createAdminClient();

  const target = await resolveOwnedTarget(admin, userId, body?.sessionId, body?.groupId);
  if (target instanceof NextResponse) return target;

  const people = await getPeople(admin, recipientIds);
  if (people.size !== recipientIds.length) {
    return jsonError("One or more people not found", 404);
  }

  const { error } = await admin.from("session_shares").upsert(
    recipientIds.map((recipientId) => ({
      owner_id: userId,
      recipient_id: recipientId,
      [target.column]: target.id,
    })),
    { onConflict: `${target.column},recipient_id`, ignoreDuplicates: true },
  );

  if (error) return jsonError(error.message, 500);

  return listShares(admin, userId, target);
}
