-- Netgain AI private prospect proposal review. Apply to staging first.
-- This does not insert, update or delete a CRM record.
begin;

create table if not exists public.netgain_ai_prospect_proposals (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  request_id uuid not null,
  revision uuid not null default gen_random_uuid(),
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  status text not null default 'pending' check (status in ('pending','approved','rejected','expired')),
  created_at timestamptz not null default clock_timestamp(),
  expires_at timestamptz not null,
  resolved_at timestamptz,
  unique (owner_id, request_id),
  check (expires_at > created_at and expires_at <= created_at + interval '30 minutes'),
  check ((status = 'pending') = (resolved_at is null))
);
create index if not exists netgain_ai_prospect_proposals_owner_feed
  on public.netgain_ai_prospect_proposals (owner_id, created_at desc, id desc);

alter table public.netgain_ai_prospect_proposals enable row level security;
revoke all on public.netgain_ai_prospect_proposals from public, anon, authenticated, service_role;
grant select on public.netgain_ai_prospect_proposals to service_role;
grant insert (owner_id, request_id, payload, created_at, expires_at) on public.netgain_ai_prospect_proposals to service_role;
-- Payload, owner, expiry, request ID, and revision cannot be edited by the runtime role.
grant update (status, resolved_at) on public.netgain_ai_prospect_proposals to service_role;

create or replace function public.netgain_ai_prospect_projection(
  p_row public.netgain_ai_prospect_proposals, p_at timestamptz
)
returns jsonb
language sql stable security invoker set search_path = ''
as $fn$
  select jsonb_build_object(
    'id', p_row.id, 'revision', p_row.revision, 'payload', p_row.payload,
    'created_at', p_row.created_at, 'expires_at', p_row.expires_at,
    'status', case when p_row.status = 'pending' and p_row.expires_at <= p_at then 'expired' else p_row.status end,
    'resolved_at', case when p_row.status = 'pending' and p_row.expires_at <= p_at then p_row.expires_at else p_row.resolved_at end
  )
$fn$;

create or replace function public.netgain_ai_create_prospect_proposal(p_owner uuid, p_request uuid, p_payload jsonb)
returns jsonb
language plpgsql security invoker set search_path = ''
as $fn$
declare
  v_row public.netgain_ai_prospect_proposals%rowtype;
  v_payload jsonb;
  v_name text;
  v_email text;
  v_business text;
  v_note text;
  v_at timestamptz;
begin
  if p_owner is null or p_request is null or jsonb_typeof(p_payload) is distinct from 'object' then
    raise exception 'Invalid prospect proposal' using errcode = '22023';
  end if;
  if (p_payload - array['name','email','business','note']) <> '{}'::jsonb
    or jsonb_typeof(p_payload->'name') is distinct from 'string'
    or jsonb_typeof(p_payload->'email') is distinct from 'string'
    or (p_payload ? 'business' and jsonb_typeof(p_payload->'business') <> 'string')
    or (p_payload ? 'note' and jsonb_typeof(p_payload->'note') <> 'string') then
    raise exception 'Invalid prospect proposal' using errcode = '22023';
  end if;

  v_name := btrim(p_payload->>'name');
  v_email := lower(btrim(p_payload->>'email'));
  v_business := nullif(btrim(p_payload->>'business'), '');
  v_note := nullif(btrim(p_payload->>'note'), '');
  if char_length(v_name) not between 1 and 120 or v_name ~ '[[:cntrl:]]'
    or char_length(v_email) > 254 or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
    or char_length(v_business) > 160 or v_business ~ '[[:cntrl:]]'
    or char_length(v_note) > 1000 or translate(v_note, E'\n\t', '') ~ '[[:cntrl:]]' then
    raise exception 'Invalid prospect proposal' using errcode = '22023';
  end if;

  v_payload := jsonb_strip_nulls(jsonb_build_object('name', v_name, 'email', v_email, 'business', v_business, 'note', v_note));
  v_at := clock_timestamp();
  insert into public.netgain_ai_prospect_proposals (owner_id, request_id, payload, created_at, expires_at)
    values (p_owner, p_request, v_payload, v_at, v_at + interval '30 minutes')
    on conflict (owner_id, request_id) do nothing returning * into v_row;
  if found then
    return jsonb_build_object('proposal', public.netgain_ai_prospect_projection(v_row, v_at), 'replayed', false);
  end if;

  select * into v_row from public.netgain_ai_prospect_proposals
    where owner_id = p_owner and request_id = p_request for update;
  if not found or v_row.payload <> v_payload then return null; end if;
  return jsonb_build_object('proposal', public.netgain_ai_prospect_projection(v_row, clock_timestamp()), 'replayed', true);
end;
$fn$;

create or replace function public.netgain_ai_get_prospect_proposal(p_owner uuid, p_id uuid)
returns jsonb
language sql stable security invoker set search_path = ''
as $fn$
  select public.netgain_ai_prospect_projection(p, statement_timestamp())
  from public.netgain_ai_prospect_proposals p where p.owner_id = p_owner and p.id = p_id
$fn$;

create or replace function public.netgain_ai_list_prospect_proposals(p_owner uuid)
returns jsonb
language sql stable security invoker set search_path = ''
as $fn$
  select coalesce(jsonb_agg(
    public.netgain_ai_prospect_projection(p.row_data, statement_timestamp()) order by p.created_at desc, p.id desc
  ), '[]'::jsonb)
  from (
    select source as row_data, source.created_at, source.id
    from public.netgain_ai_prospect_proposals source where source.owner_id = p_owner
    order by source.created_at desc, source.id desc limit 100
  ) p
$fn$;

create or replace function public.netgain_ai_resolve_prospect_proposal(p_owner uuid, p_id uuid, p_revision uuid, p_decision text)
returns jsonb
language plpgsql security invoker set search_path = ''
as $fn$
declare
  v_row public.netgain_ai_prospect_proposals%rowtype;
  v_status text;
  v_at timestamptz;
begin
  if p_owner is null or p_id is null or p_revision is null or p_decision is null
    or p_decision not in ('approve','reject') then
    raise exception 'Invalid prospect decision' using errcode = '22023';
  end if;

  select * into v_row from public.netgain_ai_prospect_proposals
    where owner_id = p_owner and id = p_id and revision = p_revision for update;
  if not found then return null; end if;

  v_at := clock_timestamp();
  v_status := case when p_decision = 'approve' then 'approved' else 'rejected' end;
  if v_row.status <> 'pending' then
    if v_row.status <> v_status and v_row.status <> 'expired' then return null; end if;
    return jsonb_build_object('proposal', public.netgain_ai_prospect_projection(v_row, v_at), 'replayed', true);
  end if;

  if v_row.expires_at <= v_at then v_status := 'expired'; end if;
  update public.netgain_ai_prospect_proposals
    set status = v_status, resolved_at = case when v_status = 'expired' then v_row.expires_at else v_at end
    where owner_id = p_owner and id = p_id and revision = p_revision and status = 'pending'
    returning * into v_row;
  if not found then return null; end if;

  return jsonb_build_object('proposal', public.netgain_ai_prospect_projection(v_row, v_at), 'replayed', false);
end;
$fn$;

revoke all on function
  public.netgain_ai_prospect_projection(public.netgain_ai_prospect_proposals, timestamptz),
  public.netgain_ai_create_prospect_proposal(uuid, uuid, jsonb),
  public.netgain_ai_get_prospect_proposal(uuid, uuid),
  public.netgain_ai_list_prospect_proposals(uuid),
  public.netgain_ai_resolve_prospect_proposal(uuid, uuid, uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function
  public.netgain_ai_prospect_projection(public.netgain_ai_prospect_proposals, timestamptz),
  public.netgain_ai_create_prospect_proposal(uuid, uuid, jsonb),
  public.netgain_ai_get_prospect_proposal(uuid, uuid),
  public.netgain_ai_list_prospect_proposals(uuid),
  public.netgain_ai_resolve_prospect_proposal(uuid, uuid, uuid, text)
  to service_role;

commit;
