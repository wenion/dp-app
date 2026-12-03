"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

type ReceivedItem = {
  id: string;
  type: "session" | "group";
  name: string;
  owner: { email: string | null; fullName: string | null };
  sessionCount: number;
  eventCount: number;
  sharedAt: string;
};

/** Everything other people have shared with me. */
export default function SharedWithMePage() {
  const [items, setItems] = useState<ReceivedItem[]>();
  const [error, setError] = useState<string>();

  useEffect(() => {
    fetch("/api/shares/received")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("Failed to load."))))
      .then((data) => setItems(data.items))
      .catch((e) => setError(e.message));
  }, []);

  return (
    <div className="h-full overflow-auto px-6 py-5">
      <div className="mb-4 flex items-baseline justify-between">
        <h1 className="text-xl font-bold">Shared with me</h1>
        <Link href="/session" className="text-sm text-violet-600 hover:underline">
          ← My sessions
        </Link>
      </div>

      {error && <p className="text-sm text-destructive">{error}</p>}
      {!items && !error && <p className="text-sm text-muted-foreground">Loading…</p>}
      {items?.length === 0 && (
        <p className="text-sm text-muted-foreground">
          Nothing has been shared with you yet. When someone shares a session or group with you,
          it appears here.
        </p>
      )}

      {!!items?.length && (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Shared by</TableHead>
              <TableHead>Name</TableHead>
              <TableHead>Sessions</TableHead>
              <TableHead>Events</TableHead>
              <TableHead>Shared</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((item) => (
              <TableRow key={item.id}>
                <TableCell>{item.owner.fullName || item.owner.email}</TableCell>
                <TableCell>
                  <span className="mr-2">{item.name}</span>
                  <Badge variant="secondary">{item.type === "group" ? "Group" : "Session"}</Badge>
                </TableCell>
                <TableCell className="tabular-nums">{item.sessionCount}</TableCell>
                <TableCell className="tabular-nums">{item.eventCount.toLocaleString()}</TableCell>
                <TableCell>{new Date(item.sharedAt).toLocaleDateString()}</TableCell>
                <TableCell className="text-right">
                  <Button asChild size="sm" variant="outline">
                    <Link href={`/session/shared/${item.id}`}>Open</Link>
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}
