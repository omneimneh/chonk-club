-- Chonk Club schema.
-- Everything is reached through the Cloudflare Worker with the secret key, so the
-- browser-facing roles (anon, authenticated) get no access at all: RLS is on for
-- every table, with no policies, and their grants are revoked.

create table public.groups (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(name) between 2 and 40),
  emoji       text not null default '🐱' check (char_length(emoji) <= 16),
  invite_code text not null unique,
  created_at  timestamptz not null default now()
);

create table public.members (
  id              uuid primary key default gen_random_uuid(),
  group_id        uuid not null references public.groups(id) on delete cascade,
  username        text not null check (char_length(username) between 2 and 20),
  is_admin        boolean not null default false,
  avatar_seed     text not null default substr(md5(random()::text), 1, 12),
  avatar_svg      text check (char_length(avatar_svg) <= 16000),
  unit            text not null default 'kg' check (unit in ('kg', 'lb')),
  start_kg        numeric(6,2) check (start_kg between 20 and 400),
  goal_kg         numeric(6,2) check (goal_kg between 20 and 400),
  share_weights   boolean not null default false,
  milestone_pct   numeric(5,2) not null default 0,
  goal_reached_at timestamptz,
  created_at      timestamptz not null default now(),
  last_seen_at    timestamptz not null default now()
);
create unique index members_group_username_key on public.members (group_id, lower(username));
create index members_group_idx on public.members (group_id);

-- A device's sign-in. Only the SHA-256 of the token is kept.
create table public.sessions (
  token_hash   text primary key,
  member_id    uuid not null references public.members(id) on delete cascade,
  created_at   timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
create index sessions_member_idx on public.sessions (member_id);

-- One-time codes that sign an existing member in on another device.
create table public.link_codes (
  code_hash  text primary key,
  member_id  uuid not null references public.members(id) on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index link_codes_member_idx on public.link_codes (member_id);

create table public.weigh_ins (
  id         uuid primary key default gen_random_uuid(),
  group_id   uuid not null references public.groups(id) on delete cascade,
  member_id  uuid not null references public.members(id) on delete cascade,
  logged_on  date not null,
  weight_kg  numeric(6,2) not null check (weight_kg between 20 and 400),
  created_at timestamptz not null default now(),
  unique (member_id, logged_on)
);
create index weigh_ins_group_idx on public.weigh_ins (group_id, logged_on);

create table public.posts (
  id         uuid primary key default gen_random_uuid(),
  group_id   uuid not null references public.groups(id) on delete cascade,
  member_id  uuid references public.members(id) on delete cascade,
  kind       text not null check (kind in ('text', 'weighin', 'join', 'milestone', 'avatar')),
  body       text check (char_length(body) <= 500),
  meta       jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index posts_group_idx on public.posts (group_id, created_at desc);
create index posts_member_idx on public.posts (member_id);

create table public.reactions (
  post_id    uuid not null references public.posts(id) on delete cascade,
  member_id  uuid not null references public.members(id) on delete cascade,
  emoji      text not null check (emoji in ('🔥', '💪', '😂', '🍩', '👏', '😱')),
  created_at timestamptz not null default now(),
  primary key (post_id, member_id, emoji)
);
create index reactions_member_idx on public.reactions (member_id);

-- Fixed-window counters for rate limits. A bucket's name carries its window,
-- e.g. 'ai:ip:<hash>:d:2026-12-08'.
create table public.rate_limits (
  bucket     text primary key,
  count      integer not null default 0,
  updated_at timestamptz not null default now()
);

alter table public.groups      enable row level security;
alter table public.members     enable row level security;
alter table public.sessions    enable row level security;
alter table public.link_codes  enable row level security;
alter table public.weigh_ins   enable row level security;
alter table public.posts       enable row level security;
alter table public.reactions   enable row level security;
alter table public.rate_limits enable row level security;

-- Takes one unit from every bucket, or none if any bucket is already at its limit.
create or replace function public.take_quota(p_buckets text[], p_limits integer[])
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  i integer;
begin
  if array_length(p_buckets, 1) is distinct from array_length(p_limits, 1) then
    raise exception 'buckets and limits differ in length';
  end if;

  insert into rate_limits (bucket, count)
  select b, 0 from unnest(p_buckets) as b
  on conflict (bucket) do nothing;

  perform 1 from rate_limits where bucket = any(p_buckets) order by bucket for update;

  for i in 1 .. array_length(p_buckets, 1) loop
    if (select count from rate_limits where bucket = p_buckets[i]) >= p_limits[i] then
      return false;
    end if;
  end loop;

  update rate_limits set count = count + 1, updated_at = now() where bucket = any(p_buckets);
  return true;
end;
$$;

-- Housekeeping, run daily by the Worker's cron trigger.
create or replace function public.cleanup()
returns void
language sql
security definer
set search_path = public
as $$
  delete from rate_limits where updated_at < now() - interval '40 days';
  delete from link_codes where expires_at < now();
  delete from sessions where last_seen_at < now() - interval '365 days';
$$;

revoke all on all tables in schema public from anon, authenticated;
revoke all on function public.take_quota(text[], integer[]) from public, anon, authenticated;
revoke all on function public.cleanup() from public, anon, authenticated;
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant execute on function public.take_quota(text[], integer[]) to service_role;
grant execute on function public.cleanup() to service_role;
