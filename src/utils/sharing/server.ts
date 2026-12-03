import { NextResponse } from "next/server";
import jwt from "jsonwebtoken";
import type { SupabaseClient } from "@supabase/supabase-js";

import { createClient as createServerClient } from "@/utils/supabase/server";
import type { SessionRow } from "@/types/session";

/* ------------------------------------------------------------------ */
/* Shared helpers for the groups / sharing API routes.                 */
/* ------------------------------------------------------------------ */

export function jsonError(message: string, status: number) {
  return NextResponse.json({ error: message }, { status });
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_RE.test(value);
}

/** A non-empty list of unique UUIDs, or null if the input isn't one. */
export function parseUuidList(value: unknown, max = 500): string[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > max) {
    return null;
  }
  if (!value.every(isUuid)) return null;
  return [...new Set(value as string[])];
}

export async function readJson<T>(req: Request): Promise<T | null> {
  try {
    return (await req.json()) as T;
  } catch {
    return null;
  }
}

/**
 * The calling user's id: extension bearer token or web session cookie.
 * Same rules as the existing API routes.
 */
export async function getRequestUserId(
  req: Request,
): Promise<string | NextResponse> {
  const auth = req.headers.get("authorization");

  if (auth?.startsWith("Bearer ")) {
    try {
      const payload = jwt.verify(
        auth.slice(7),
        process.env.EXTENSION_JWT_SECRET!,
      ) as { sub?: string; scope?: string };

      if (payload.scope !== "extension" || !payload.sub) {
        return jsonError("Forbidden", 403);
      }
      return payload.sub;
    } catch {
      return jsonError("Invalid token", 401);
    }
  }

  const supabase = await createServerClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) return jsonError("Unauthorized", 401);

  return user.id;
}

/* ------------------------------------------------------------------ */
/* People                                                              */
/* ------------------------------------------------------------------ */

export type PersonSummary = {
  id: string;
  email: string | null;
  fullName: string | null;
  avatarUrl: string | null;
};

export async function getPeople(
  admin: SupabaseClient,
  ids: string[],
): Promise<Map<string, PersonSummary>> {
  const people = new Map<string, PersonSummary>();
  if (ids.length === 0) return people;

  const { data } = await admin
    .from("profiles")
    .select("id, email, full_name, avatar_url")
    .in("id", [...new Set(ids)]);

  for (const p of data ?? []) {
    people.set(p.id, {
      id: p.id,
      email: p.email,
      fullName: p.full_name,
      avatarUrl: p.avatar_url,
    });
  }
  return people;
}

/* ------------------------------------------------------------------ */
/* Ownership checks                                                    */
/* ------------------------------------------------------------------ */

export async function getOwnedGroup(
  admin: SupabaseClient,
  userId: string,
  groupId: string,
) {
  if (!isUuid(groupId)) return null;

  const { data } = await admin
    .from("session_groups")
    .select("id, name, owner_id, created_at, updated_at")
    .eq("id", groupId)
    .eq("owner_id", userId)
    .maybeSingle();

  return data;
}

/** True only if every session id exists and belongs to the user. */
export async function ownsAllSessions(
  admin: SupabaseClient,
  userId: string,
  sessionIds: string[],
): Promise<boolean> {
  const { count, error } = await admin
    .from("sessions")
    .select("client_id", { count: "exact", head: true })
    .eq("user_id", userId)
    .in("client_id", sessionIds);

  return !error && count === sessionIds.length;
}

/* ------------------------------------------------------------------ */
/* Session shape returned by sharing endpoints                         */
/* ------------------------------------------------------------------ */

export type SharedSessionRow = Pick<
  SessionRow,
  | "client_id" | "name" | "started_at" | "ended_at" | "event_count" | "urls"
  | "capture_state" | "upload_status"
> & { group_id: string | null };

export const SHARED_SESSION_COLUMNS =
  "client_id, name, started_at, ended_at, event_count, urls, group_id, capture_state, upload_status";

export function toSessionSummary(row: SharedSessionRow) {
  return {
    clientId: row.client_id,
    name: row.name ?? undefined,
    startedAt: row.started_at,
    endedAt: row.ended_at ?? undefined,
    eventCount: row.event_count,
    urls: row.urls ?? [],
    captureState: row.capture_state,
    uploadStatus: row.upload_status,
    groupId: row.group_id,
  };
}
