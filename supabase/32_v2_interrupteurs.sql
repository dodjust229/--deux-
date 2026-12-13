-- QSPICY v2 · Interrupteurs de mise en ligne. À appliquer après 29 (et 30).
-- payments_enabled = false : aucun paiement n'est demandé, les 5 paliers sont ouverts à tous.
-- Pour activer les pass plus tard : update public.qspicy_config set enabled = true where key = 'payments_enabled';
begin;
create table if not exists public.qspicy_config (
  key text primary key,
  enabled boolean not null,
  updated_at timestamptz not null default now()
);
alter table public.qspicy_config enable row level security;
revoke all on public.qspicy_config from public, anon, authenticated;
insert into public.qspicy_config(key, enabled) values ('payments_enabled', false)
  on conflict (key) do nothing;

create or replace function public._room_has_pass(p_room_id uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select not coalesce((select enabled from public.qspicy_config where key = 'payments_enabled'), false)
      or exists (
        select 1 from public.players p join public.qspicy_passes s on s.user_id = p.user_id
         where p.room_id = p_room_id and p.status = 'active'
           and s.status = 'active' and s.expires_at > now());
$$;
revoke execute on function public._room_has_pass(uuid) from public, anon, authenticated;
commit;
