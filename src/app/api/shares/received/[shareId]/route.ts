import { NextResponse } from "next/server";

import { createAdminClient } from "@/utils/supabase/admin";
import { getReceived } from "@/utils/sharing/received";
import { getRequestUserId, isUuid, jsonError } from "@/utils/sharing/server";

type Params = { params: Promise<{ shareId: string }> };

/**
 * Open one thing shared with me: its details plus the sessions in it.
 * Also records when it was opened (shown to the owner as "opened …").
 */
export async function GET(req: Request, { params }: Params) {
  const userId = await getRequestUserId(req);
  if (userId instanceof NextResponse) return userId;

  const { shareId } = await params;
  if (!isUuid(shareId)) return jsonError("Share not found", 404);

  const admin = createAdminClient();

  try {
    const item = await getReceived(admin, userId, shareId);
    if (!item) return jsonError("Share not found", 404);

    // Record the open so the owner sees "opened <date>" in the share dialog.
    await admin
      .from("session_shares")
      .update({ last_opened_at: new Date().toISOString() })
      .eq("id", shareId)
      .eq("recipient_id", userId);

    return NextResponse.json(item);
  } catch (e) {
    return jsonError((e as Error).message, 500);
  }
}
