-- Ejecutar en el SQL Editor de Supabase. Conserva el historial de catalog_events.
begin;

create table if not exists public.catalog_events (
  id bigint generated always as identity primary key,
  occurred_at timestamptz not null default now(),
  event text not null check (event in (
    'view', 'page_view', 'contact_open', 'call_click',
    'whatsapp_click', 'download_click', 'share_click'
  )),
  visitor text not null check (length(visitor) between 8 and 64),
  session text not null check (length(session) between 8 and 64),
  page smallint not null default 0 check (page between 0 and 7),
  target text not null default '' check (length(target) <= 15)
);

alter table public.catalog_events add column if not exists event_id text;
alter table public.catalog_events
  add column if not exists utm_source varchar(120),
  add column if not exists utm_medium varchar(120),
  add column if not exists utm_campaign varchar(120),
  add column if not exists utm_content varchar(120),
  add column if not exists utm_term varchar(120);

create unique index if not exists catalog_events_event_id_uidx
  on public.catalog_events (event_id);

-- Los eventos previos a esta migración pueden conservar su formato original.
alter table public.catalog_events
  drop constraint if exists catalog_events_payload_check;
alter table public.catalog_events
  add constraint catalog_events_payload_check check (
    event_id is not null and event_id ~ '^[a-zA-Z0-9-]{8,64}$'
    and visitor ~ '^[a-zA-Z0-9-]{8,64}$'
    and session ~ '^[a-zA-Z0-9-]{8,64}$'
    and (
      (event in ('view', 'contact_open', 'share_click') and page = 0 and target = '')
      or (event in ('page_view', 'download_click') and page between 1 and 7 and target = '')
      or (event in ('call_click', 'whatsapp_click') and page = 0 and target ~ '^[0-9]{10,15}$')
    )
  ) not valid;

create index if not exists catalog_events_occurred_at_idx
  on public.catalog_events (occurred_at desc);

create table if not exists public.catalog_admins (
  user_id uuid primary key references auth.users (id) on delete cascade
);
alter table public.catalog_admins enable row level security;
revoke all on public.catalog_admins from public, anon, authenticated;
grant select on public.catalog_admins to authenticated;

drop policy if exists catalog_admins_read_self on public.catalog_admins;
create policy catalog_admins_read_self on public.catalog_admins
  for select to authenticated
  using (user_id = (select auth.uid()));

alter table public.catalog_events enable row level security;
revoke all on public.catalog_events from public, anon, authenticated;
grant insert (event_id, event, visitor, session, page, target,
              utm_source, utm_medium, utm_campaign, utm_content, utm_term)
  on public.catalog_events to anon;
grant select (occurred_at, event, visitor, session, page, target,
              utm_source, utm_medium, utm_campaign, utm_content, utm_term)
  on public.catalog_events to authenticated;

drop policy if exists catalog_events_insert on public.catalog_events;
create policy catalog_events_insert on public.catalog_events
  for insert to anon with check (true);

drop policy if exists catalog_events_admin_read on public.catalog_events;
create policy catalog_events_admin_read on public.catalog_events
  for select to authenticated
  using (exists (select 1 from public.catalog_admins where user_id = (select auth.uid())));

create or replace function public.catalog_metrics(p_from date, p_to date)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
begin
  if not exists (select 1 from public.catalog_admins where user_id = (select auth.uid())) then
    raise insufficient_privilege using message = 'Acceso al catálogo reservado para administradores';
  end if;

  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 365 then
    raise invalid_parameter_value using message = 'Elige un periodo válido de hasta 366 días';
  end if;

  return (
    with period as materialized (
      select event, visitor, session, page, target,
             utm_source, utm_medium, utm_campaign, utm_content, utm_term,
             (occurred_at at time zone 'America/Bogota')::date as day
      from public.catalog_events
      where occurred_at >= (p_from::timestamp at time zone 'America/Bogota')
        and occurred_at < ((p_to + 1)::timestamp at time zone 'America/Bogota')
    ),
    totals as (
      select count(*) filter (where event = 'view') as visits,
             count(distinct visitor) as visitors,
             count(distinct session) as sessions,
             count(*) filter (where event = 'page_view') as page_views,
             count(*) filter (where event = 'contact_open') as contact_opens,
             count(*) filter (where event = 'call_click') as calls,
             count(*) filter (where event = 'whatsapp_click') as whatsapp,
             count(*) filter (where event = 'download_click') as downloads,
             count(*) filter (where event = 'share_click') as shares
      from period
    ),
    daily_counts as (
      select day, count(*) filter (where event = 'view') as visits,
             count(*) filter (where event = 'page_view') as page_views,
             count(*) filter (where event = 'call_click') as calls,
             count(*) filter (where event = 'whatsapp_click') as whatsapp
      from period group by day
    ),
    daily as (
      select p_from + dates.offset_days as day,
             coalesce(daily_counts.visits, 0) as visits,
             coalesce(daily_counts.page_views, 0) as page_views,
             coalesce(daily_counts.calls, 0) as calls,
             coalesce(daily_counts.whatsapp, 0) as whatsapp
      from generate_series(0, p_to - p_from) as dates(offset_days)
      left join daily_counts on daily_counts.day = p_from + dates.offset_days
    ),
    page_counts as (
      select page, count(*) filter (where event = 'page_view') as views,
             count(*) filter (where event = 'download_click') as downloads
      from period where event in ('page_view', 'download_click') group by page
    ),
    pages as (
      select numbers.page, coalesce(page_counts.views, 0) as views,
             coalesce(page_counts.downloads, 0) as downloads
      from generate_series(1, 7) as numbers(page)
      left join page_counts using (page)
    ),
    contacts as (
      select target, count(*) filter (where event = 'call_click') as calls,
             count(*) filter (where event = 'whatsapp_click') as whatsapp
      from period where event in ('call_click', 'whatsapp_click') and target <> ''
      group by target
    ),
    campaigns as (
      select utm_campaign, utm_source, utm_medium, utm_content, utm_term,
             count(*) filter (where event = 'view') as visits,
             count(*) filter (where event = 'call_click') as calls,
             count(*) filter (where event = 'whatsapp_click') as whatsapp,
             count(*) filter (where event = 'download_click') as downloads
      from period
      where event in ('view', 'call_click', 'whatsapp_click', 'download_click')
      group by utm_campaign, utm_source, utm_medium, utm_content, utm_term
    )
    select jsonb_build_object(
      'totals', (select to_jsonb(totals) from totals),
      'daily', (select jsonb_agg(daily order by day) from daily),
      'pages', (select jsonb_agg(pages order by page) from pages),
      'contacts', coalesce((select jsonb_agg(contacts order by target) from contacts), '[]'::jsonb),
      'campaigns', coalesce((
        select jsonb_agg(campaigns order by visits desc, utm_campaign, utm_source, utm_medium, utm_content, utm_term)
        from campaigns
      ), '[]'::jsonb)
    )
  );
end;
$$;

revoke all on function public.catalog_metrics(date, date) from public, anon, authenticated;
grant execute on function public.catalog_metrics(date, date) to authenticated;

notify pgrst, 'reload schema';

commit;
