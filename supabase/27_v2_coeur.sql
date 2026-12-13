-- QSPICY v2 · Cœur du jeu À Deux (à appliquer après 26_v2_securite.sql, puis 28_cartes_v2.sql).
-- Additif : les salons et fonctions v1 continuent de marcher.
--  * profil de joueur : pronom, « en couple / pas en couple », limite secrète (palier 1 à 5),
--    case secrète « on a déjà été intimes » ;
--  * paquet qui monte d'un palier toutes les 6 cartes, plafonné à la plus basse limite secrète ;
--  * « On reste là » / « On redescend » reconstruisent la suite du paquet pendant la partie ;
--  * les limites et la case passé commun ne sont jamais renvoyées à l'autre joueur.
begin;

alter table public.catalog add column if not exists palier integer;
alter table public.catalog add column if not exists public_cible text not null default 'les_deux';
alter table public.catalog add column if not exists format text not null default 'a_deux';
alter table public.catalog add column if not exists passe_commun boolean not null default false;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'catalog_palier_check') then
    alter table public.catalog add constraint catalog_palier_check check (palier is null or palier between 1 and 5);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'catalog_public_cible_check') then
    alter table public.catalog add constraint catalog_public_cible_check check (public_cible in ('couple','pas_couple','les_deux'));
  end if;
end $$;

alter table public.players add column if not exists pronoun text;
alter table public.players add column if not exists relation text;
alter table public.players add column if not exists max_palier integer;
alter table public.players add column if not exists passe_commun boolean not null default false;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'players_pronoun_check') then
    alter table public.players add constraint players_pronoun_check check (pronoun is null or pronoun in ('il','elle','iel'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'players_relation_check') then
    alter table public.players add constraint players_relation_check check (relation is null or relation in ('couple','pas_couple'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'players_max_palier_check') then
    alter table public.players add constraint players_max_palier_check check (max_palier is null or max_palier between 1 and 5);
  end if;
end $$;

alter table public.rooms add column if not exists edition text not null default 'v1';
alter table public.rooms add column if not exists v2_cap integer;
alter table public.rooms add column if not exists v2_public text;
alter table public.rooms add column if not exists v2_passe boolean not null default false;

-- Profil v2 : seulement avant le lancement, chacun pour soi.
create or replace function public.set_v2_profile(
  p_room_id uuid, p_player_token text, p_pronoun text, p_relation text, p_max_palier integer, p_passe_commun boolean
) returns boolean
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare me public.players; r public.rooms;
begin
  me := public._player_for(p_room_id, p_player_token);
  select * into r from public.rooms where id = p_room_id;
  if r.status <> 'waiting' then raise exception 'E_STATE: Le profil se règle avant le lancement.'; end if;
  if p_pronoun not in ('il','elle','iel') then raise exception 'E_PROFILE: Pronom invalide.'; end if;
  if p_relation not in ('couple','pas_couple') then raise exception 'E_PROFILE: Choisis « en couple » ou « pas en couple ».'; end if;
  if p_max_palier is null or p_max_palier not between 1 and 5 then raise exception 'E_PROFILE: Limite invalide (1 à 5).'; end if;
  update public.players
     set pronoun = p_pronoun, relation = p_relation, max_palier = p_max_palier, passe_commun = coalesce(p_passe_commun, false)
   where id = me.id;
  return true;
end $$;

-- Ce que chacun peut savoir : les pronoms de tous, le statut commun, et seulement SES propres réglages secrets.
create or replace function public.get_v2_profile(p_room_id uuid, p_player_token text) returns jsonb
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare me public.players; r public.rooms;
begin
  me := public._player_for(p_room_id, p_player_token);
  select * into r from public.rooms where id = p_room_id;
  return jsonb_build_object(
    'edition', r.edition,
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

-- Paquet montant : 6 cartes par palier de p_start à p_cap (8 au dernier palier).
create or replace function public._v2_build_deck(
  p_start integer, p_cap integer, p_first_count integer, p_public text, p_passe boolean, p_excluded text[]
) returns text[]
language plpgsql volatile security definer set search_path = public, extensions, pg_temp as $$
declare v_deck text[] := '{}'; v_pal integer; v_take integer; v_ids text[];
begin
  if p_start > p_cap then p_start := p_cap; end if;
  for v_pal in p_start .. p_cap loop
    v_take := case when v_pal = p_start and p_first_count is not null then p_first_count
                   when v_pal = p_cap then 8 else 6 end;
    select coalesce(array_agg(id), '{}') into v_ids from (
      select c.id from public.catalog c
       where c.palier = v_pal and c.format = 'a_deux'
         and c.public_cible in (p_public, 'les_deux')
         and (not c.passe_commun or p_passe)
         and not (c.id = any(coalesce(p_excluded, '{}') || v_deck))
       order by random() limit v_take) s;
    v_deck := v_deck || v_ids;
  end loop;
  return v_deck;
end $$;

create or replace function public.start_v2_game(p_room_id uuid, p_player_token text) returns boolean
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare me public.players; r public.rooms; v_cap integer; v_public text; v_passe boolean; v_ids text[];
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
         edition = 'v2', room_kind = 'couple', v2_cap = v_cap, v2_public = v_public, v2_passe = v_passe,
         updated_at = now(), last_activity = now()
   where id = p_room_id;
  return true;
end $$;

-- « On reste là » ou « On redescend » : n'importe quel joueur, à tout moment de la partie.
create or replace function public.v2_climb(p_room_id uuid, p_player_token text, p_action text) returns jsonb
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare me public.players; r public.rooms; v_now integer; v_start integer; v_keep text[]; v_next text[];
begin
  me := public._player_for(p_room_id, p_player_token);
  select * into r from public.rooms where id = p_room_id for update;
  if r.edition <> 'v2' or r.status not in ('playing','paused') then raise exception 'E_STATE: Aucune partie À Deux en cours.'; end if;
  if p_action not in ('rester','redescendre') then raise exception 'E_ACTION: Action inconnue.'; end if;

  select c.palier into v_now from public.catalog c where c.id = r.interaction_ids[r.current_index + 1];
  v_now := coalesce(v_now, 1);
  v_start := case when p_action = 'rester' then v_now else greatest(1, v_now - 1) end;
  v_keep := r.interaction_ids[1 : r.current_index + 1];
  v_next := public._v2_build_deck(v_start, greatest(v_start, r.v2_cap), 6, r.v2_public, r.v2_passe,
                                  coalesce(r.played_interaction_ids, '{}') || v_keep);
  if coalesce(cardinality(v_next), 0) = 0 then
    v_next := public._v2_build_deck(v_start, greatest(v_start, r.v2_cap), 6, r.v2_public, r.v2_passe, v_keep);
  end if;

  update public.rooms
     set interaction_ids = v_keep || v_next,
         played_interaction_ids = coalesce(played_interaction_ids, '{}') || v_next,
         updated_at = now(), last_activity = now()
   where id = p_room_id;
  return jsonb_build_object('palier', v_start, 'total', cardinality(v_keep || v_next));
end $$;

revoke execute on function public._v2_build_deck(integer, integer, integer, text, boolean, text[]) from public, anon, authenticated;
revoke execute on function public.set_v2_profile(uuid, text, text, text, integer, boolean) from public;
revoke execute on function public.get_v2_profile(uuid, text) from public;
revoke execute on function public.start_v2_game(uuid, text) from public;
revoke execute on function public.v2_climb(uuid, text, text) from public;
grant execute on function public.set_v2_profile(uuid, text, text, text, integer, boolean) to anon;
grant execute on function public.get_v2_profile(uuid, text) to anon;
grant execute on function public.start_v2_game(uuid, text) to anon;
grant execute on function public.v2_climb(uuid, text, text) to anon;

commit;
