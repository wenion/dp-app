-- Session sharing: owners can group their sessions and share
-- a single session or a whole group (read-only) with other users.

-- 1. Groups of sessions, owned by one user.
create table if not exists public.session_groups (
  id uuid primary key default gen_random_uuid(),

  owner_id uuid not null
    references auth.users(id)
    on delete cascade,

  name text not null,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_session_groups_owner
  on public.session_groups(owner_id);

-- 2. A session belongs to at most one group (null = ungrouped).
--    Deleting a group leaves its sessions ungrouped.
alter table public.sessions
  add column group_id uuid
    references public.session_groups(id)
    on delete set null;

create index idx_sessions_group
  on public.sessions(group_id);

-- 3. Shares: exactly one of session_id / group_id is set.
--    Stopping a share deletes the row.
create table if not exists public.session_shares (
  id uuid primary key default gen_random_uuid(),

  owner_id uuid not null
    references auth.users(id)
    on delete cascade,

  recipient_id uuid not null
    references auth.users(id)
    on delete cascade,

  session_id uuid
    references public.sessions(client_id)
    on delete cascade,

  group_id uuid
    references public.session_groups(id)
    on delete cascade,

  created_at timestamptz not null default now(),
  last_opened_at timestamptz,

  constraint session_shares_one_target
    check (num_nonnulls(session_id, group_id) = 1),

  constraint session_shares_not_self
    check (owner_id <> recipient_id),

  constraint session_shares_session_recipient_unique
    unique (session_id, recipient_id),

  constraint session_shares_group_recipient_unique
    unique (group_id, recipient_id)
);

create index idx_session_shares_recipient
  on public.session_shares(recipient_id);

create index idx_session_shares_owner
  on public.session_shares(owner_id);

-- 4. Only the server (service role) touches these tables.
alter table public.session_groups enable row level security;
alter table public.session_shares enable row level security;
