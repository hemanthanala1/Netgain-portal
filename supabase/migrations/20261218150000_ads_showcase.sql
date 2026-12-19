-- Source versions remain in ads_reports. A v2 document is a normalized batch of
-- facts with shared column metadata, original line references and hierarchy IDs.
begin;
alter table public.ads_reports
  drop constraint if exists ads_reports_platform_check,
  add constraint ads_reports_platform_check check (platform in
    ('google','meta','linkedin','x','chatgpt','jiohotstar','mixed')),
  add column if not exists import_batch uuid,
  add column if not exists fingerprint text,
  add column if not exists replaces uuid references public.ads_reports(id);
create unique index if not exists ads_active_digest on public.ads_reports(client_id,fingerprint)
  where status='active' and fingerprint is not null;
create index if not exists ads_scope on public.ads_reports(client_id,published_to_client,created_at)
  where status='active';

-- Version switch and insert must succeed together, including the unique index check.
create or replace function public.ads_rotate_source() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.replaces is not null then
    update public.ads_reports set status='replaced',published_to_client=false,
      published_at=null,updated_at=now()
    where id=new.replaces and client_id=new.client_id and status='active';
    if not found then raise exception 'Source is no longer active for this client'; end if;
  end if;
  return new;
end $$;
drop trigger if exists ads_rotate_source on public.ads_reports;
create trigger ads_rotate_source before insert on public.ads_reports
  for each row execute function public.ads_rotate_source();

-- Strategies are never part of the raw report payload returned by the legacy API.
create table if not exists public.ads_editions (
  id uuid primary key default gen_random_uuid(),
  client_id text not null references public.crm_clients(id),
  scope_key text not null, filters jsonb not null, source_ids uuid[] not null,
  snapshot jsonb not null, strategy text not null check(char_length(strategy)<=6000),
  approved boolean not null default false, author text not null,
  created_at timestamptz not null default now()
);
alter table public.ads_editions enable row level security;
revoke all on public.ads_editions from anon,authenticated;
grant select, insert on public.ads_editions to service_role;
create index if not exists ads_edition_lookup on public.ads_editions(client_id,scope_key,created_at desc);

create or replace function public.ads_save_edition(
 p_client text,p_key text,p_filters jsonb,p_ids uuid[],p_snapshot jsonb,
 p_strategy text,p_approve boolean,p_author text
) returns uuid language plpgsql security invoker set search_path = '' as $$
declare new_id uuid;
begin
  perform id from public.ads_reports where client_id=p_client and status='active'
    and id=any(p_ids) order by id for update;
  if cardinality(p_ids) is null or cardinality(p_ids)=0 or
     cardinality(p_ids)<>(select count(*) from public.ads_reports
       where client_id=p_client and status='active' and id=any(p_ids)) then
    raise exception 'Source selection changed';
  end if;
  insert into public.ads_editions(client_id,scope_key,filters,source_ids,snapshot,strategy,approved,author)
    values (p_client,p_key,p_filters,p_ids,p_snapshot,p_strategy,p_approve,p_author) returning id into new_id;
  if p_approve then
    update public.ads_reports set published_to_client=true,published_at=now(),
      published_by=p_author,updated_at=now() where client_id=p_client and id=any(p_ids);
  end if;
  return new_id;
end $$;
revoke execute on function public.ads_save_edition(text,text,jsonb,uuid[],jsonb,text,boolean,text) from public,anon,authenticated;
grant execute on function public.ads_save_edition(text,text,jsonb,uuid[],jsonb,text,boolean,text) to service_role;
commit;
