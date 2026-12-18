import { NextResponse } from "next/server";

import { createAdminClient } from "@/utils/supabase/admin";
import { getRequestUserId, isUuid, jsonError } from "@/utils/sharing/server";

type Params = { params: Promise<{ shareId: string }> };

/**
 * Stop sharing. Only the owner can do this; access ends immediately.
 */
export async function DELETE(req: Request, { params }: Params) {
  const userId = await getRequestUserId(req);
  if (userId instanceof NextResponse) return userId;

  const { shareId } = await params;
  if (!isUuid(shareId)) return jsonError("Share not found", 404);

  const admin = createAdminClient();

  const { data, error } = await admin
    .from("session_shares")
    .delete()
    .eq("id", shareId)
    .eq("owner_id", userId)
    .select("id");

  if (error) return jsonError(error.message, 500);
  if (!data?.length) return jsonError("Share not found", 404);

  return NextResponse.json({ ok: true });
}
