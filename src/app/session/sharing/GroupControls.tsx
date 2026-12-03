import { useEffect, useState } from "react";
import { Check, ChevronDown, ChevronRight, FolderPlus, MoreHorizontal, Share2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";

import { useSelectedSession, useSession, type SessionGroup } from "../Context";
import { ShareDialog } from "./ShareDialog";

// Small JSON fetch helper: throws with the API's error message on failure.
async function send(method: string, url: string, body?: unknown) {
  const response = await fetch(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) {
    const { error } = await response.json().catch(() => ({}));
    throw new Error(error ?? "Something went wrong.");
  }
  return response.json();
}

/** Small dialog that asks for a group name (create / rename). */
function NameDialog({
  open,
  onOpenChange,
  title,
  initial = "",
  confirmLabel,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  initial?: string;
  confirmLabel: string;
  onSubmit: (name: string) => Promise<void>;
}) {
  const [name, setName] = useState(initial);
  const [error, setError] = useState<string>();

  useEffect(() => {
    if (open) {
      setName(initial);
      setError(undefined);
    }
  }, [open, initial]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await onSubmit(name.trim());
      onOpenChange(false);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <form onSubmit={submit} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
          </DialogHeader>
          <Input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Essay 2 — Ethics critique"
          />
          {error && <p className="text-sm text-destructive">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={!name.trim()}>
              {confirmLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Shown on the selected session (owner only):
 * pick its group, and share just this session.
 */
export function SessionActions() {
  const session = useSelectedSession();
  const { sessions, setSessions, groups, refreshGroups } = useSession();
  const [naming, setNaming] = useState(false);
  const [sharing, setSharing] = useState(false);

  if (!session) return null;

  const current = groups.find((g) => g.id === session.groupId);

  // After any group change: update the session locally, then refresh group counts.
  const setGroup = (groupId: string | null) => {
    setSessions(
      sessions.map((s) => (s.clientId === session.clientId ? { ...s, groupId } : s)),
    );
    refreshGroups();
  };

  const moveTo = async (groupId: string) => {
    await send("POST", `/api/groups/${groupId}/sessions`, { sessionIds: [session.clientId] });
    setGroup(groupId);
  };

  const ungroup = async () => {
    await send("DELETE", `/api/groups/${session.groupId}/sessions`, {
      sessionIds: [session.clientId],
    });
    setGroup(null);
  };

  const createWith = async (name: string) => {
    const group = await send("POST", "/api/groups", { name, sessionIds: [session.clientId] });
    setGroup(group.id);
  };

  return (
    <div className="flex shrink-0 items-center gap-2">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="sm" className="max-w-[220px]">
            <span className="truncate">{current ? current.name : "Add to group"}</span>
            <ChevronDown />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-[200px]">
          {groups.map((g) => (
            <DropdownMenuItem key={g.id} onSelect={() => g.id !== session.groupId && moveTo(g.id)}>
              <Check className={g.id === session.groupId ? "opacity-100" : "opacity-0"} />
              <span className="truncate">{g.name}</span>
            </DropdownMenuItem>
          ))}
          {groups.length > 0 && <DropdownMenuSeparator />}
          <DropdownMenuItem onSelect={() => setNaming(true)}>
            <FolderPlus />
            New group…
          </DropdownMenuItem>
          {current && (
            <DropdownMenuItem onSelect={ungroup}>Remove from group</DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      <Button size="sm" onClick={() => setSharing(true)}>
        <Share2 />
        Share
      </Button>

      <NameDialog
        open={naming}
        onOpenChange={setNaming}
        title="New group"
        confirmLabel="Create and add"
        onSubmit={createWith}
      />
      <ShareDialog
        open={sharing}
        onOpenChange={setSharing}
        target={{
          sessionId: session.clientId,
          name: session.name ?? "Untitled session",
          sessionCount: 1,
          group: current,
        }}
      />
    </div>
  );
}

/**
 * Sidebar header above a group's sessions: collapse, share the whole group,
 * rename or delete it. With no group it's the "Ungrouped" header.
 */
export function GroupHeader({
  group,
  count,
  collapsed,
  onToggle,
}: {
  group: SessionGroup | null;
  count: number;
  collapsed: boolean;
  onToggle: () => void;
}) {
  const { sessions, setSessions, refreshGroups } = useSession();
  const [renaming, setRenaming] = useState(false);
  const [sharing, setSharing] = useState(false);

  const rename = async (name: string) => {
    await send("PATCH", `/api/groups/${group!.id}`, { name });
    await refreshGroups();
  };

  const remove = async () => {
    if (
      !window.confirm(
        `Delete “${group!.name}”? Its sessions are kept and become ungrouped. Anyone it was shared with loses access.`,
      )
    ) {
      return;
    }
    await send("DELETE", `/api/groups/${group!.id}`);
    // Server set group_id to null on delete; mirror that locally.
    setSessions(sessions.map((s) => (s.groupId === group!.id ? { ...s, groupId: null } : s)));
    await refreshGroups();
  };

  return (
    <div className="flex items-center gap-1 border-b bg-muted/40 py-1.5 pl-2 pr-2">
      <button
        type="button"
        onClick={onToggle}
        className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
      >
        {collapsed ? (
          <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
        ) : (
          <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
        )}
        <span className={`truncate text-sm font-semibold ${group ? "" : "text-muted-foreground"}`}>
          {group ? group.name : "Ungrouped"}
        </span>
        <span className="shrink-0 text-xs text-muted-foreground">· {count}</span>
      </button>

      {group && (
        <>
          <Button size="xs" variant="outline" onClick={() => setSharing(true)}>
            <Share2 />
            Share
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="icon-xs" variant="ghost" aria-label="Group options">
                <MoreHorizontal />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => setRenaming(true)}>Rename</DropdownMenuItem>
              <DropdownMenuItem onSelect={remove}>Delete group</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          <NameDialog
            open={renaming}
            onOpenChange={setRenaming}
            title="Rename group"
            initial={group.name}
            confirmLabel="Save"
            onSubmit={rename}
          />
          <ShareDialog
            open={sharing}
            onOpenChange={setSharing}
            target={{ groupId: group.id, name: group.name, sessionCount: group.sessionCount }}
          />
        </>
      )}
    </div>
  );
}
