import { NextResponse } from "next/server";

import { createAdminClient } from "@/utils/supabase/admin";
import { getRequestUserId, jsonError } from "@/utils/sharing/server";

const MIN_QUERY_LENGTH = 2;
const MAX_RESULTS = 10;

/**
 * Find people to share with, by name or email.  GET /api/users/search?q=…
 * Any signed-in user can find any other user (decision for now).
 */
export async function GET(req: Request) {
  const userId = await getRequestUserId(req);
  if (userId instanceof NextResponse) return userId;

  const raw = (new URL(req.url).searchParams.get("q") ?? "").trim();

  // Drop characters that have meaning in the filter syntax, escape wildcards.
  const q = raw.replace(/[,()*\\]/g, "").replace(/[%_]/g, "\\$&").slice(0, 100);

  if (q.length < MIN_QUERY_LENGTH) {
    return NextResponse.json({ items: [] });
  }

  const admin = createAdminClient();

  const { data, error } = await admin
    .from("profiles")
    .select("id, email, full_name, avatar_url")
    .neq("id", userId)
    .or(`email.ilike.%${q}%,full_name.ilike.%${q}%`)
    .order("email", { ascending: true })
    .limit(MAX_RESULTS);

  if (error) return jsonError(error.message, 500);

  return NextResponse.json({
    items: (data ?? []).map((p) => ({
      id: p.id,
      email: p.email,
      fullName: p.full_name,
      avatarUrl: p.avatar_url,
    })),
  });
}
