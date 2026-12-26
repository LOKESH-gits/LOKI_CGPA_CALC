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

-- Private profile photo storage.
-- Images are stored in Supabase Storage, not in JSONB or Google Sheets.
insert into storage.buckets
  (id, name, public, file_size_limit, allowed_mime_types)
values
  (
    'profile-photos',
    'profile-photos',
    false,
    52428800,
    array['image/jpeg', 'image/png', 'image/webp']
  )
on conflict (id) do update
set
  public = false,
  file_size_limit = 52428800,
  allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];
