-- Netgain AI Phase 1. Apply first to a dedicated staging database.
-- No legacy AI Hub tables/policies, business records, or permissions are changed.
begin;

create table if not exists public.netgain_ai_conversations (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 120),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  archived_at timestamptz,
  unique (owner_id, id)
);
create index if not exists netgain_ai_conversations_owner_feed
  on public.netgain_ai_conversations (owner_id, updated_at desc, id desc)
  where archived_at is null;

create table if not exists public.netgain_ai_messages (
  id uuid primary key default gen_random_uuid(),
  ordinal bigint generated always as identity unique,
  owner_id uuid not null,
  conversation_id uuid not null,
  role text not null check (role in ('user', 'assistant')),
  content text not null check (char_length(btrim(content)) between 1 and 32000),
  created_at timestamptz not null default clock_timestamp(),
  foreign key (owner_id, conversation_id)
    references public.netgain_ai_conversations (owner_id, id) on delete cascade
);
create index if not exists netgain_ai_messages_owner_thread
  on public.netgain_ai_messages (owner_id, conversation_id, ordinal desc);

create table if not exists public.netgain_ai_execution_events (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  conversation_id uuid not null,
  provider text not null check (provider in ('openai','openrouter','gemini','claude','anthropic','custom')),
  model text not null check (char_length(model) between 1 and 160),
  status text not null check (status in ('succeeded','failed','cancelled','blocked')),
  input_tokens integer check (input_tokens between 0 and 10000000),
  output_tokens integer check (output_tokens between 0 and 10000000),
  total_tokens integer check (total_tokens between 0 and 10000000),
  created_at timestamptz not null default clock_timestamp(),
  foreign key (owner_id, conversation_id)
    references public.netgain_ai_conversations (owner_id, id) on delete cascade
);
create index if not exists netgain_ai_execution_events_owner_feed
  on public.netgain_ai_execution_events (owner_id, created_at desc);

create table if not exists public.netgain_ai_request_quotas (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  utc_day date not null,
  utc_month date not null,
  daily_used integer not null check (daily_used >= 0),
  monthly_used integer not null check (monthly_used >= 0)
);

-- Browser roles cannot access these records even when signed in. All access is
-- via Netgain's server endpoints, which require current staff membership and
-- pass the authenticated user's UUID. The Service Role itself bypasses RLS.
alter table public.netgain_ai_conversations enable row level security;
alter table public.netgain_ai_messages enable row level security;
alter table public.netgain_ai_request_quotas enable row level security;
alter table public.netgain_ai_execution_events enable row level security;
revoke all on public.netgain_ai_conversations, public.netgain_ai_messages, public.netgain_ai_request_quotas, public.netgain_ai_execution_events
  from public, anon, authenticated, service_role;
grant select, insert, update on public.netgain_ai_conversations to service_role;
grant select, insert on public.netgain_ai_messages to service_role;
grant select, insert, update on public.netgain_ai_request_quotas to service_role;
grant insert on public.netgain_ai_execution_events to service_role;
revoke all on sequence public.netgain_ai_messages_ordinal_seq from public, anon, authenticated, service_role;
grant usage on sequence public.netgain_ai_messages_ordinal_seq to service_role;

-- Lock/check the active owned thread in the same transaction as appending and
-- update its activity timestamp. A stale owner or archived thread returns no row.
create or replace function public.netgain_ai_append_message(
  p_owner uuid, p_conversation uuid, p_role text, p_content text
)
returns table (id uuid, role text, content text, created_at timestamptz)
language plpgsql security invoker set search_path = ''
as $fn$
begin
  perform 1 from public.netgain_ai_conversations as c
    where c.owner_id = p_owner and c.id = p_conversation and c.archived_at is null
    for update;
  if not found then return; end if;

  return query
    insert into public.netgain_ai_messages as m (owner_id, conversation_id, role, content)
      values (p_owner, p_conversation, p_role, p_content)
      returning m.id, m.role, m.content, m.created_at;

  update public.netgain_ai_conversations as c
    set updated_at = clock_timestamp()
    where c.owner_id = p_owner and c.id = p_conversation;
end;
$fn$;
revoke all on function public.netgain_ai_append_message(uuid, uuid, text, text) from public, anon, authenticated, service_role;
grant execute on function public.netgain_ai_append_message(uuid, uuid, text, text) to service_role;

-- One counter row and one row lock per actor serializes concurrent requests.
-- Counts requests, not model tokens/charges; there is no best-effort fallback.
create or replace function public.netgain_ai_reserve_request(
  p_owner uuid, p_daily_limit integer, p_monthly_limit integer
)
returns boolean
language plpgsql security invoker set search_path = ''
as $fn$
declare
  v_today date;
  v_month date;
  v_row public.netgain_ai_request_quotas%rowtype;
begin
  if p_owner is null or p_daily_limit is null or p_monthly_limit is null
    or p_daily_limit < 1 or p_monthly_limit < 1
    or p_daily_limit > 1000000 or p_monthly_limit > 1000000 then
    return false;
  end if;

  v_today := (clock_timestamp() at time zone 'UTC')::date;
  v_month := date_trunc('month', v_today::timestamp)::date;
  insert into public.netgain_ai_request_quotas (owner_id, utc_day, utc_month, daily_used, monthly_used)
    values (p_owner, v_today, v_month, 0, 0) on conflict (owner_id) do nothing;

  select * into strict v_row from public.netgain_ai_request_quotas
    where owner_id = p_owner for update;

  -- Recompute after waiting for the row to handle midnight safely.
  v_today := (clock_timestamp() at time zone 'UTC')::date;
  v_month := date_trunc('month', v_today::timestamp)::date;
  if v_row.utc_day <> v_today then v_row.daily_used := 0; end if;
  if v_row.utc_month <> v_month then v_row.monthly_used := 0; end if;
  if v_row.daily_used >= p_daily_limit or v_row.monthly_used >= p_monthly_limit then
    return false;
  end if;

  update public.netgain_ai_request_quotas as q
    set utc_day = v_today, utc_month = v_month,
        daily_used = v_row.daily_used + 1, monthly_used = v_row.monthly_used + 1
    where q.owner_id = p_owner;
  return true;
end;
$fn$;
revoke all on function public.netgain_ai_reserve_request(uuid, integer, integer) from public, anon, authenticated, service_role;
grant execute on function public.netgain_ai_reserve_request(uuid, integer, integer) to service_role;

commit;
