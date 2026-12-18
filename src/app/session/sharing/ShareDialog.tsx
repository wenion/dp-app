import { useCallback, useEffect, useState } from "react";
import { Search } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

type Person = {
  id: string;
  email: string | null;
  fullName: string | null;
};

type Share = {
  id: string;
  recipient: Person;
  sharedAt: string;
  lastOpenedAt: string | null;
};

export type ShareTarget = {
  sessionId?: string;
  groupId?: string;
  name: string;
  sessionCount: number;
  // A session's group: lets the user pick "just this session" or "whole group".
  group?: { id: string; name: string; sessionCount: number };
};

const label = (p: Person) => p.fullName || p.email || "Unknown user";
const day = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });

/**
 * Share a single session or a group with other people, see who already
 * has access, and stop sharing.
 */
export function ShareDialog({
  target: initialTarget,
  open,
  onOpenChange,
}: {
  target: ShareTarget;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  // "session" or "group": only switchable when the session belongs to a group.
  const [scope, setScope] = useState<"session" | "group">("session");
  const group = initialTarget.group;
  const target: ShareTarget =
    scope === "group" && group
      ? { groupId: group.id, name: group.name, sessionCount: group.sessionCount }
      : initialTarget;
  const [shares, setShares] = useState<Share[]>([]);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Person[]>([]);
  const [selected, setSelected] = useState<Map<string, Person>>(new Map());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const targetQuery = target.groupId
    ? `groupId=${target.groupId}`
    : `sessionId=${target.sessionId}`;

  const loadShares = useCallback(async () => {
    const response = await fetch(`/api/shares?${targetQuery}`);
    if (response.ok) setShares((await response.json()).items);
  }, [targetQuery]);

  // Fresh start each time the dialog opens.
  useEffect(() => {
    if (!open) return;
    setScope("session");
    setQuery("");
    setResults([]);
    setSelected(new Map());
    setError(undefined);
  }, [open]);

  // Who has access: reload when opened or when switching session ↔ group.
  useEffect(() => {
    if (open) loadShares();
  }, [open, loadShares]);

  // Search people as the user types.
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setResults([]);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(
          `/api/users/search?q=${encodeURIComponent(q)}`,
          { signal: controller.signal },
        );
        if (response.ok) setResults((await response.json()).items);
      } catch {
        /* aborted */
      }
    }, 200);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  const toggle = (person: Person) => {
    setSelected((current) => {
      const next = new Map(current);
      if (next.has(person.id)) next.delete(person.id);
      else next.set(person.id, person);
      return next;
    });
  };

  const share = async () => {
    setBusy(true);
    setError(undefined);
    const response = await fetch("/api/shares", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sessionId: target.sessionId,
        groupId: target.groupId,
        recipientIds: [...selected.keys()],
      }),
    });
    setBusy(false);
    if (!response.ok) {
      setError((await response.json()).error ?? "Could not share.");
      return;
    }
    setShares((await response.json()).items);
    setSelected(new Map());
    setQuery("");
  };

  const stopSharing = async (shareId: string) => {
    const response = await fetch(`/api/shares/${shareId}`, { method: "DELETE" });
    if (response.ok) setShares((current) => current.filter((s) => s.id !== shareId));
  };

  // People who already have access show "Has access" instead of a checkbox.
  const sharedIds = new Set(shares.map((s) => s.recipient.id));
  const what = target.groupId
    ? `all ${target.sessionCount} session${target.sessionCount === 1 ? "" : "s"} in this group, including sessions you add later`
    : "this session";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Share “{target.name}”</DialogTitle>
          <DialogDescription>
            People you add can view {what}, read-only. You can stop sharing at any time.
          </DialogDescription>
        </DialogHeader>

        {/* What to share: only offered when the session is in a group */}
        {group && (
          <div className="grid grid-cols-2 gap-2">
            {(["session", "group"] as const).map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => setScope(value)}
                className={`rounded-md border px-3 py-2 text-left text-sm ${
                  scope === value ? "border-violet-600 bg-violet-50" : "hover:bg-muted/50"
                }`}
              >
                <span className="block font-medium">
                  {value === "session" ? "Just this session" : "Whole group"}
                </span>
                <span className="block truncate text-xs text-muted-foreground">
                  {value === "session"
                    ? initialTarget.name
                    : `${group.name} · ${group.sessionCount} session${group.sessionCount === 1 ? "" : "s"}`}
                </span>
              </button>
            ))}
          </div>
        )}

        {/* Find people */}
        <div className="space-y-2">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search people by name or email"
              className="pl-9"
            />
          </div>

          {[...selected.values(), ...results.filter((p) => !selected.has(p.id))].map((person) => {
            const already = sharedIds.has(person.id);
            return (
              <label
                key={person.id}
                className="flex cursor-pointer items-center justify-between gap-3 rounded-md px-3 py-2 hover:bg-muted/50"
              >
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium">{label(person)}</span>
                  {person.fullName && (
                    <span className="block truncate text-xs text-muted-foreground">{person.email}</span>
                  )}
                </span>
                {already ? (
                  <span className="shrink-0 text-xs text-muted-foreground">Has access</span>
                ) : (
                  <Checkbox checked={selected.has(person.id)} onCheckedChange={() => toggle(person)} />
                )}
              </label>
            );
          })}

          {query.trim().length >= 2 && results.length === 0 && (
            <p className="px-3 text-xs text-muted-foreground">No one found.</p>
          )}
        </div>

        {/* Who already has access */}
        {shares.length > 0 && (
          <div className="space-y-1 border-t pt-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Shared with
            </p>
            {shares.map((s) => (
              <div key={s.id} className="flex items-center justify-between gap-3 py-1.5">
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium">{label(s.recipient)}</span>
                  <span className="block text-xs text-muted-foreground">
                    since {day(s.sharedAt)}
                    {s.lastOpenedAt ? ` · opened ${day(s.lastOpenedAt)}` : " · not opened yet"}
                  </span>
                </span>
                <Button variant="outline" size="sm" onClick={() => stopSharing(s.id)}>
                  Stop sharing
                </Button>
              </div>
            ))}
          </div>
        )}

        {error && <p className="text-sm text-destructive">{error}</p>}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Done
          </Button>
          <Button disabled={selected.size === 0 || busy} onClick={share}>
            {selected.size === 0
              ? "Share"
              : `Share with ${selected.size} ${selected.size === 1 ? "person" : "people"}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
