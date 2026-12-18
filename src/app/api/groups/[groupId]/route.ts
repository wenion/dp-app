import { NextResponse } from "next/server";

import { createAdminClient } from "@/utils/supabase/admin";
import {
  getOwnedGroup,
  getRequestUserId,
  jsonError,
  readJson,
} from "@/utils/sharing/server";

const MAX_NAME_LENGTH = 120;

type Params = { params: Promise<{ groupId: string }> };

/**
 * Rename a group. Body: { name: string }
 */
export async function PATCH(req: Request, { params }: Params) {
  const userId = await getRequestUserId(req);
  if (userId instanceof NextResponse) return userId;

  const { groupId } = await params;
  const body = await readJson<{ name?: unknown }>(req);
  const name = typeof body?.name === "string" ? body.name.trim() : "";

  if (!name || name.length > MAX_NAME_LENGTH) {
    return jsonError(`Name is required (max ${MAX_NAME_LENGTH} characters)`, 400);
  }

  const admin = createAdminClient();

  if (!(await getOwnedGroup(admin, userId, groupId))) {
    return jsonError("Group not found", 404);
  }

  const { data, error } = await admin
    .from("session_groups")
    .update({ name, updated_at: new Date().toISOString() })
    .eq("id", groupId)
    .eq("owner_id", userId)
    .select("id, name, created_at, updated_at")
    .single();

  if (error) return jsonError(error.message, 500);

  return NextResponse.json({
    id: data.id,
    name: data.name,
    createdAt: data.created_at,
    updatedAt: data.updated_at,
  });
}

/**
 * Delete a group. Its sessions become ungrouped (they are NOT deleted),
 * and anyone the group was shared with loses access to it.
 */
export async function DELETE(req: Request, { params }: Params) {
  const userId = await getRequestUserId(req);
  if (userId instanceof NextResponse) return userId;

  const { groupId } = await params;
  const admin = createAdminClient();

  if (!(await getOwnedGroup(admin, userId, groupId))) {
    return jsonError("Group not found", 404);
  }

  const { error } = await admin
    .from("session_groups")
    .delete()
    .eq("id", groupId)
    .eq("owner_id", userId);

  if (error) return jsonError(error.message, 500);

  return NextResponse.json({ ok: true });
}
