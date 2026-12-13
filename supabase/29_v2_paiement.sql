-- QSPICY v2 · Pass payants (étape 3 du cahier des charges).
-- À appliquer après 27 et 28. Nécessite Supabase Auth (connexion par code e-mail) pour la personne qui paie.
--  * Paliers 1 et 2 gratuits. Paliers 3 à 5 : il suffit qu'UN des deux joueurs ait un pass actif
--    (« un seul paie, les deux jouent »).
--  * Tarifs (FCFA) : soirée 300 (24 h), mois 1 500 (30 j), année 7 500 (365 j). Pas d'offre à vie.
--    Pour changer de grille, modifier la fonction _pass_plan ci-dessous ET la fonction qspicy-checkout.
--  * Les joueurs restent anonymes : seul le payeur se connecte, puis rattache son pass au salon.
--  * Aucune écriture client sur les paiements : seules les fonctions serveur (service_role) écrivent.
begin;

create or replace function public._pass_plan(p_plan text)
returns table(amount integer, duration interval)
language sql immutable security definer set search_path = public, pg_temp as $$
  select v.amount, v.duration from (values
    ('soiree', 300, interval '24 hours'),
    ('mois', 1500, interval '30 days'),
    ('annee', 7500, interval '365 days')
  ) v(plan, amount, duration) where v.plan = p_plan
$$;

create table if not exists public.qspicy_payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  idempotency_key uuid not null,
  plan text not null check (plan in ('soiree','mois','annee')),
  provider text not null default 'fedapay' check (provider = 'fedapay'),
  provider_transaction_id text unique,
  amount integer not null check (amount > 0),
  currency text not null default 'XOF' check (currency = 'XOF'),
  status text not null default 'pending' check (status in ('pending','approved','declined','canceled','refunded')),
  payment_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  approved_at timestamptz,
  unique (user_id, idempotency_key)
);

create table if not exists public.qspicy_passes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  payment_id uuid not null unique references public.qspicy_payments(id) on delete cascade,
  plan text not null check (plan in ('soiree','mois','annee')),
  status text not null default 'active' check (status in ('active','expired','revoked')),
  starts_at timestamptz not null default now(),
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  constraint qspicy_pass_period_valid check (expires_at > starts_at)
);
create index if not exists qspicy_passes_user_idx on public.qspicy_passes(user_id, expires_at desc) where status = 'active';

alter table public.qspicy_payments enable row level security;
alter table public.qspicy_passes enable row level security;
drop policy if exists "Chacun lit ses paiements" on public.qspicy_payments;
create policy "Chacun lit ses paiements" on public.qspicy_payments for select to authenticated
  using (user_id = (select auth.uid()) and coalesce((auth.jwt()->>'is_anonymous')::boolean, false) = false);
drop policy if exists "Chacun lit ses pass" on public.qspicy_passes;
create policy "Chacun lit ses pass" on public.qspicy_passes for select to authenticated
  using (user_id = (select auth.uid()) and coalesce((auth.jwt()->>'is_anonymous')::boolean, false) = false);
revoke all on public.qspicy_payments, public.qspicy_passes from public, anon, authenticated;
grant select on public.qspicy_payments, public.qspicy_passes to authenticated;
grant all on public.qspicy_payments, public.qspicy_passes to service_role;

alter table public.players add column if not exists user_id uuid;
alter table public.rooms add column if not exists v2_paid boolean not null default false;

create or replace function public._room_has_pass(p_room_id uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from public.players p join public.qspicy_passes s on s.user_id = p.user_id
     where p.room_id = p_room_id and p.status = 'active'
       and s.status = 'active' and s.expires_at > now())
$$;

-- Le payeur, connecté, rattache son pass à sa place dans le salon (jeton de joueur exigé).
create or replace function public.link_pass_to_room(p_room_id uuid, p_player_token text) returns jsonb
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare me public.players;
begin
  if auth.uid() is null or coalesce((auth.jwt()->>'is_anonymous')::boolean, false) then
    raise exception 'E_ACCOUNT: Connecte-toi pour utiliser ton pass.';
  end if;
  me := public._player_for(p_room_id, p_player_token);
  update public.players set user_id = auth.uid() where id = me.id;
  return jsonb_build_object('paid', public._room_has_pass(p_room_id));
end $$;

-- Lancement : sans pass, la partie s'arrête au palier 2, sans révéler les limites de chacun.
create or replace function public.start_v2_game(p_room_id uuid, p_player_token text) returns boolean
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare me public.players; r public.rooms; v_cap integer; v_public text; v_passe boolean; v_ids text[]; v_paid boolean;
begin
  me := public._player_for(p_room_id, p_player_token);
  select * into r from public.rooms where id = p_room_id for update;
  if r.mode <> 'couple' then raise exception 'E_MODE: Ce salon n''est pas un salon À Deux.'; end if;
  if me.seat <> 1 then raise exception 'E_HOST: Seul l''hôte peut lancer la partie.'; end if;
  if r.status <> 'waiting' then raise exception 'E_STATE: La partie a déjà commencé.'; end if;
  if (select count(*) from public.players where room_id = p_room_id and status = 'active') <> 2 then
    raise exception 'E_STATE: Deux joueurs doivent être présents.';
  end if;
  if exists (select 1 from public.players where room_id = p_room_id and status = 'active'
              and (max_palier is null or relation is null or pronoun is null)) then
    raise exception 'E_PROFILE: Chaque joueur doit terminer son entrée (pronom, statut, limite).';
  end if;
  if not (select bool_and(adult_consent) from public.players where room_id = p_room_id and status = 'active') then
    raise exception 'E_CONSENT: Les deux joueurs doivent confirmer avoir 18 ans ou plus.';
  end if;

  select min(max_palier), case when bool_and(relation = 'couple') then 'couple' else 'pas_couple' end, bool_and(passe_commun)
    into v_cap, v_public, v_passe
    from public.players where room_id = p_room_id and status = 'active';
  v_paid := public._room_has_pass(p_room_id);
  if not v_paid then v_cap := least(v_cap, 2); end if;

  v_ids := public._v2_build_deck(1, v_cap, null, v_public, v_passe, r.played_interaction_ids);
  if coalesce(cardinality(v_ids), 0) < 6 then
    v_ids := public._v2_build_deck(1, v_cap, null, v_public, v_passe, '{}');
  end if;
  if coalesce(cardinality(v_ids), 0) = 0 then raise exception 'E_LEVEL_EMPTY: Aucune carte disponible.'; end if;

  update public.players set ack_index = -1 where room_id = p_room_id;
  update public.rooms
     set status = 'playing', current_index = 0, interaction_ids = v_ids,
         played_interaction_ids = coalesce(played_interaction_ids, '{}') || v_ids,
         adult_enabled = true, selected_level = 1, current_level = 1,
         edition = 'v2', room_kind = 'couple', v2_cap = v_cap, v2_public = v_public, v2_passe = v_passe, v2_paid = v_paid,
         updated_at = now(), last_activity = now()
   where id = p_room_id;
  return true;
end $$;

-- Le profil dit seulement si le salon est débloqué, jamais qui a payé ni les limites.
create or replace function public.get_v2_profile(p_room_id uuid, p_player_token text) returns jsonb
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare me public.players; r public.rooms;
begin
  me := public._player_for(p_room_id, p_player_token);
  select * into r from public.rooms where id = p_room_id;
  return jsonb_build_object(
    'edition', r.edition,
    'paid', public._room_has_pass(p_room_id),
    'players', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'pronoun', pronoun, 'ready', max_palier is not null) order by seat)
                           from public.players where room_id = p_room_id and status = 'active'), '[]'::jsonb),
    'relation', case
      when (select count(*) from public.players where room_id = p_room_id and status = 'active' and relation is not null) < 2 then null
      when (select bool_and(relation = 'couple') from public.players where room_id = p_room_id and status = 'active') then 'couple'
      else 'pas_couple' end,
    'mine', jsonb_build_object('pronoun', me.pronoun, 'relation', me.relation, 'max_palier', me.max_palier, 'passe_commun', me.passe_commun),
    'current_palier', (select c.palier from public.catalog c where c.id = r.interaction_ids[r.current_index + 1])
  );
end $$;

revoke execute on function public._pass_plan(text) from public, anon, authenticated;
revoke execute on function public._room_has_pass(uuid) from public, anon, authenticated;
revoke execute on function public.link_pass_to_room(uuid, text) from public, anon;
grant execute on function public.link_pass_to_room(uuid, text) to authenticated;
grant execute on function public._pass_plan(text) to service_role;

commit;
