import { NextResponse } from "next/server";

import { createAdminClient } from "@/utils/supabase/admin";
import { listReceived } from "@/utils/sharing/received";
import { getRequestUserId, jsonError } from "@/utils/sharing/server";

/**
 * "Shared with me": every session or group other people shared with me.
 * List view, so the per-session list is left out (see /received/[shareId]).
 */
export async function GET(req: Request) {
  const userId = await getRequestUserId(req);
  if (userId instanceof NextResponse) return userId;

  try {
    const items = await listReceived(createAdminClient(), userId);
    return NextResponse.json({
      items: items.map((item) => ({ ...item, sessions: undefined })),
    });
  } catch (e) {
    return jsonError((e as Error).message, 500);
  }
}
