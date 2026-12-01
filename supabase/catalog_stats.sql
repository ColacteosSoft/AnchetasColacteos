-- Ejecutar una vez en el SQL Editor del proyecto Supabase.
-- Solo la función de Vercel usa la clave secreta para insertar eventos.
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

create index if not exists catalog_events_occurred_at_idx
  on public.catalog_events (occurred_at desc);
create index if not exists catalog_events_event_page_idx
  on public.catalog_events (event, page);

alter table public.catalog_events enable row level security;
revoke all on public.catalog_events from anon, authenticated;
grant select, insert on public.catalog_events to service_role;
grant usage, select on sequence public.catalog_events_id_seq to service_role;

-- Consultas de ejemplo para el SQL Editor:
-- select count(distinct visitor) as visitantes,
--        count(*) filter (where event = 'view') as visitas
-- from public.catalog_events;
-- select page, count(*) as vistas
-- from public.catalog_events where event = 'page_view'
-- group by page order by page;
-- select event, count(*) as total
-- from public.catalog_events
-- where event in ('whatsapp_click', 'call_click', 'contact_open')
-- group by event order by total desc;
