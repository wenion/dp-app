"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, usePathname, useRouter, useSearchParams } from "next/navigation";

import { cn } from "@/lib/utils";
import type { Session } from "@/types/session";

import { useSession } from "../../Context";
import { SessionProvider } from "../../Provider";
import { SessionContent } from "../../SessionContent";

type ReceivedDetail = {
  type: "session" | "group";
  name: string;
  owner: { email: string | null; fullName: string | null };
  sessions: Session[];
};

/**
 * Read-only view of something shared with me: its sessions on the left,
 * the usual session details + traces on the right.
 */
function SharedView() {
  const { shareId } = useParams<{ shareId: string }>();
  const router = useRouter();
  const pathname = usePathname();
  const clientId = useSearchParams().get("clientId");
  const { sessions, setSessions } = useSession();
  const [detail, setDetail] = useState<ReceivedDetail>();
  const [error, setError] = useState<string>();

  useEffect(() => {
    fetch(`/api/shares/received/${shareId}`)
      .then((r) =>
        r.ok ? r.json() : Promise.reject(new Error("This is no longer shared with you.")),
      )
      .then((data: ReceivedDetail) => {
        setDetail(data);
        setSessions(data.sessions);
      })
      .catch((e) => setError(e.message));
  }, [shareId, setSessions]);

  // Open the first session automatically.
  useEffect(() => {
    if (!clientId && sessions.length) {
      router.replace(`${pathname}?clientId=${sessions[0].clientId}`, { scroll: false });
    }
  }, [clientId, sessions, pathname, router]);

  if (error) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 text-sm text-muted-foreground">
        {error}
        <Link href="/session/shared" className="text-violet-600 hover:underline">
          ← Shared with me
        </Link>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0">
      <aside className="flex w-72 shrink-0 flex-col border-r">
        <div className="space-y-1 border-b px-4 py-3">
          <Link href="/session/shared" className="text-xs text-violet-600 hover:underline">
            ← Shared with me
          </Link>
          <h2 className="truncate text-sm font-semibold">{detail?.name ?? "Loading…"}</h2>
          {detail && (
            <p className="text-xs text-muted-foreground">
              Shared by {detail.owner.fullName || detail.owner.email} · view only
            </p>
          )}
        </div>

        <div className="min-h-0 flex-1 overflow-auto">
          {detail && sessions.length === 0 && (
            <p className="px-4 py-8 text-center text-sm text-muted-foreground">
              No sessions in this group yet.
            </p>
          )}
          {sessions.map((s) => (
            <button
              key={s.clientId}
              type="button"
              onClick={() => router.replace(`${pathname}?clientId=${s.clientId}`, { scroll: false })}
              className={cn(
                "relative block w-full border-b px-4 py-3 text-left hover:bg-muted/50",
                s.clientId === clientId && "bg-violet-50 hover:bg-violet-50",
              )}
            >
              {s.clientId === clientId && (
                <div className="absolute inset-y-0 left-0 w-0.5 bg-violet-600" />
              )}
              <div className="truncate text-sm font-medium">{s.name ?? "Untitled session"}</div>
              <div className="mt-1 flex justify-between text-xs text-muted-foreground">
                <span>{new Date(s.startedAt).toLocaleString()}</span>
                <span className="tabular-nums">{s.eventCount.toLocaleString()} events</span>
              </div>
            </button>
          ))}
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        <SessionContent />
      </div>
    </div>
  );
}

export default function SharedSessionPage() {
  return (
    <SessionProvider readOnly>
      <Suspense>
        <SharedView />
      </Suspense>
    </SessionProvider>
  );
}
