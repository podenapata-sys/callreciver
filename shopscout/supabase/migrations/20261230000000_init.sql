-- ShopScout initial schema (Milestone 1).
-- Every table has an owner_id and row level security: only the owner can read or write.
-- Google data rule: from Places we store place_id only. All verified_* fields are typed by hand.

create type lead_status as enum ('new', 'contacted', 'replied', 'meeting', 'won', 'lost');
create type website_state as enum ('none', 'social_only', 'weak', 'has_site');
create type preview_status as enum ('draft', 'live', 'expired');
create type outreach_channel as enum ('email', 'whatsapp', 'call');

create or replace function set_updated_at() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- leads ---------------------------------------------------------------------
create table leads (
  id                uuid primary key default gen_random_uuid(),
  owner_id          uuid not null default auth.uid() references auth.users (id) on delete cascade,
  place_id          text not null,
  niche             text not null,
  city              text not null,
  status            lead_status not null default 'new',
  website_state     website_state not null,
  verified_name     text,
  verified_phone    text,
  verified_email    text,
  verified_address  text,
  verified_services text,
  notes             text,
  next_follow_up    date,
  deal_upfront      numeric(12, 2),
  deal_monthly      numeric(12, 2),
  currency          text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint leads_owner_place_unique unique (owner_id, place_id)
);
create index leads_owner_status_idx on leads (owner_id, status);
create trigger leads_updated_at before update on leads
  for each row execute function set_updated_at();

-- previews (used from Milestone 3) ---------------------------------------------
create table previews (
  id             uuid primary key default gen_random_uuid(),
  owner_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  lead_id        uuid not null references leads (id) on delete cascade,
  slug           text not null unique,
  template       text not null,
  content        jsonb not null default '{}'::jsonb,
  status         preview_status not null default 'draft',
  expires_at     timestamptz,
  view_count     integer not null default 0,
  last_viewed_at timestamptz
);
create index previews_lead_idx on previews (lead_id);

-- outreach (used from Milestone 4) ---------------------------------------------
create table outreach (
  id       uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  lead_id  uuid not null references leads (id) on delete cascade,
  channel  outreach_channel not null,
  draft    text not null,
  sent_at  timestamptz,
  outcome  text
);
create index outreach_lead_idx on outreach (lead_id);

-- api_usage -----------------------------------------------------------------
create table api_usage (
  id            uuid primary key default gen_random_uuid(),
  owner_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  month         text not null check (month ~ '^\d{4}-\d{2}$'),
  service       text not null,
  request_count integer not null default 0 check (request_count >= 0),
  constraint api_usage_owner_month_service_unique unique (owner_id, month, service)
);

-- Row level security: owner only, on every table ---------------------------------
alter table leads     enable row level security;
alter table previews  enable row level security;
alter table outreach  enable row level security;
alter table api_usage enable row level security;

do $$
declare t text;
begin
  foreach t in array array['leads', 'previews', 'outreach', 'api_usage'] loop
    execute format('create policy "%1$s owner select" on %1$I for select to authenticated using ((select auth.uid()) = owner_id)', t);
    execute format('create policy "%1$s owner insert" on %1$I for insert to authenticated with check ((select auth.uid()) = owner_id)', t);
    execute format('create policy "%1$s owner update" on %1$I for update to authenticated using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id)', t);
    execute format('create policy "%1$s owner delete" on %1$I for delete to authenticated using ((select auth.uid()) = owner_id)', t);
  end loop;
end;
$$;

-- Usage guard ---------------------------------------------------------------------
-- Counts one request for p_service this month unless the owner's total across
-- p_group has already reached p_limit. A transaction-level advisory lock per
-- owner+month makes the check-and-count atomic, so two quick clicks cannot both
-- slip past the limit. Runs as the caller (security invoker), so RLS still applies.
create or replace function consume_api_usage(
  p_service text,
  p_group   text[],
  p_limit   integer
)
returns table (allowed boolean, used integer)
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_owner uuid := auth.uid();
  v_month text := to_char(now() at time zone 'utc', 'YYYY-MM');
  v_used  integer;
begin
  if v_owner is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_owner::text || ':' || v_month, 0));

  select coalesce(sum(request_count), 0)::integer into v_used
  from api_usage
  where owner_id = v_owner and month = v_month and service = any (p_group);

  if v_used >= p_limit then
    return query select false, v_used;
    return;
  end if;

  insert into api_usage (owner_id, month, service, request_count)
  values (v_owner, v_month, p_service, 1)
  on conflict (owner_id, month, service)
  do update set request_count = api_usage.request_count + 1;

  return query select true, v_used + 1;
end;
$$;

revoke all on function consume_api_usage(text, text[], integer) from public, anon;
grant execute on function consume_api_usage(text, text[], integer) to authenticated;
