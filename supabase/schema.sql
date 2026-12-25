-- LOKI_CGPA CALC: durable single-instance application state store.
-- Run in Supabase SQL Editor. Never expose the service-role key in browser code.
create table if not exists public.loki_app_state (
  id text primary key check (id = 'main'),
  payload jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.loki_app_state enable row level security;
revoke all on public.loki_app_state from anon, authenticated;
grant select, insert, update on public.loki_app_state to service_role;

comment on table public.loki_app_state is
  'Private LOKI_CGPA CALC application state. Access only from trusted server-side code using the Supabase service-role key.';
