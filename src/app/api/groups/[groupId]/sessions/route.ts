import { NextResponse } from "next/server";

import { createAdminClient } from "@/utils/supabase/admin";
import {
  getOwnedGroup,
  getRequestUserId,
  jsonError,
  ownsAllSessions,
  parseUuidList,
  readJson,
} from "@/utils/sharing/server";

type Params = { params: Promise<{ groupId: string }> };

async function parseRequest(req: Request, params: Params["params"]) {
  const userId = await getRequestUserId(req);
  if (userId instanceof NextResponse) return userId;

  const { groupId } = await params;
  const body = await readJson<{ sessionIds?: unknown }>(req);
  const sessionIds = parseUuidList(body?.sessionIds);

  if (!sessionIds) {
    return jsonError("sessionIds must be a list of session ids", 400);
  }

  const admin = createAdminClient();

  if (!(await getOwnedGroup(admin, userId, groupId))) {
    return jsonError("Group not found", 404);
  }

  if (!(await ownsAllSessions(admin, userId, sessionIds))) {
    return jsonError("One or more sessions not found", 404);
  }

  return { userId, groupId, sessionIds, admin };
}

/**
 * Add sessions to a group. A session can only be in one group,
 * so this moves it out of any group it was in before.
 * Body: { sessionIds: string[] }
 */
export async function POST(req: Request, { params }: Params) {
  const parsed = await parseRequest(req, params);
  if (parsed instanceof NextResponse) return parsed;
  const { userId, groupId, sessionIds, admin } = parsed;

  const { error } = await admin
    .from("sessions")
    .update({ group_id: groupId })
    .eq("user_id", userId)
    .in("client_id", sessionIds);

  if (error) return jsonError(error.message, 500);

  return NextResponse.json({ ok: true, moved: sessionIds.length });
}

/**
 * Remove sessions from this group (they become ungrouped).
 * Body: { sessionIds: string[] }
 */
export async function DELETE(req: Request, { params }: Params) {
  const parsed = await parseRequest(req, params);
  if (parsed instanceof NextResponse) return parsed;
  const { userId, groupId, sessionIds, admin } = parsed;

  const { error } = await admin
    .from("sessions")
    .update({ group_id: null })
    .eq("user_id", userId)
    .eq("group_id", groupId)
    .in("client_id", sessionIds);

  if (error) return jsonError(error.message, 500);

  return NextResponse.json({ ok: true });
}
