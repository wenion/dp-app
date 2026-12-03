import { useCallback, useEffect, useState } from "react";

import type { Session } from "@/types/session";

import { SessionContext, type SessionGroup } from "./Context";


export function SessionProvider({
  children,
  readOnly = false,
}: {
  children: React.ReactNode;
  readOnly?: boolean;
}) {
  const [sessions, setSessions] = useState<Session[]>([]);
  const [groups, setGroups] = useState<SessionGroup[]>([]);

  // Groups only exist for the owner's own view; the shared (read-only) view skips this.
  const refreshGroups = useCallback(async () => {
    const response = await fetch("/api/groups");
    if (response.ok) setGroups((await response.json()).items);
  }, []);

  useEffect(() => {
    if (!readOnly) refreshGroups();
  }, [readOnly, refreshGroups]);

  return (
    <SessionContext.Provider
      value={{
        sessions,
        setSessions,
        groups,
        refreshGroups,
        readOnly,
      }}
    >
      {children}
    </SessionContext.Provider>
  );
}

