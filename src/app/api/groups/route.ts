import { NextResponse } from "next/server";

import { createAdminClient } from "@/utils/supabase/admin";
import {
  getRequestUserId,
  jsonError,
  ownsAllSessions,
  parseUuidList,
  readJson,
} from "@/utils/sharing/server";

const MAX_NAME_LENGTH = 120;

/**
 * List my groups, with how many sessions each holds.
 */
export async function GET(req: Request) {
  const userId = await getRequestUserId(req);
  if (userId instanceof NextResponse) return userId;

  const admin = createAdminClient();

  const { data, error } = await admin
    .from("session_groups")
    .select("id, name, created_at, updated_at, sessions(count)")
    .eq("owner_id", userId)
    .order("created_at", { ascending: false });

  if (error) return jsonError(error.message, 500);

  return NextResponse.json({
    items: (data ?? []).map((g) => ({
      id: g.id,
      name: g.name,
      createdAt: g.created_at,
      updatedAt: g.updated_at,
      sessionCount:
        (g.sessions as unknown as { count: number }[])?.[0]?.count ?? 0,
    })),
  });
}

/**
 * Create a group. Optionally move sessions into it straight away.
 * Body: { name: string, sessionIds?: string[] }
 */
export async function POST(req: Request) {
  const userId = await getRequestUserId(req);
  if (userId instanceof NextResponse) return userId;

  const body = await readJson<{ name?: unknown; sessionIds?: unknown }>(req);
  const name = typeof body?.name === "string" ? body.name.trim() : "";

  if (!name || name.length > MAX_NAME_LENGTH) {
    return jsonError(`Name is required (max ${MAX_NAME_LENGTH} characters)`, 400);
  }

  let sessionIds: string[] = [];
  if (body?.sessionIds !== undefined) {
    const parsed = parseUuidList(body.sessionIds);
    if (!parsed) return jsonError("sessionIds must be a list of session ids", 400);
    sessionIds = parsed;
  }

  const admin = createAdminClient();

  if (sessionIds.length && !(await ownsAllSessions(admin, userId, sessionIds))) {
    return jsonError("One or more sessions not found", 404);
  }

  const { data: group, error } = await admin
    .from("session_groups")
    .insert({ owner_id: userId, name })
    .select("id, name, created_at, updated_at")
    .single();

  if (error) return jsonError(error.message, 500);

  if (sessionIds.length) {
    const { error: moveError } = await admin
      .from("sessions")
      .update({ group_id: group.id })
      .eq("user_id", userId)
      .in("client_id", sessionIds);

    if (moveError) return jsonError(moveError.message, 500);
  }

  return NextResponse.json(
    {
      id: group.id,
      name: group.name,
      createdAt: group.created_at,
      updatedAt: group.updated_at,
      sessionCount: sessionIds.length,
    },
    { status: 201 },
  );
}
