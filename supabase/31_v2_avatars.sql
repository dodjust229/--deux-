-- QSPICY v2 · 12 avatars tournants, modifiables à tout moment. À appliquer après 30.
begin;
alter table public.players add column if not exists avatar_v2 text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'players_avatar_v2_check') then
    alter table public.players add constraint players_avatar_v2_check
      check (avatar_v2 is null or avatar_v2 ~ '^a(0[1-9]|1[0-2])$');
  end if;
end $$;

create or replace function public.set_v2_avatar(p_room_id uuid, p_player_token text, p_avatar text) returns boolean
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare me public.players;
begin
  me := public._player_for(p_room_id, p_player_token);
  if p_avatar is null or p_avatar !~ '^a(0[1-9]|1[0-2])$' then
    raise exception 'Avatar inconnu.' using errcode = '22023';
  end if;
  update public.players set avatar_v2 = p_avatar where id = me.id;
  return true;
end $$;

-- Même réponse qu'en 29, avec l'avatar de chaque joueur.
create or replace function public.get_v2_profile(p_room_id uuid, p_player_token text) returns jsonb
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare me public.players; r public.rooms;
begin
  me := public._player_for(p_room_id, p_player_token);
  select * into r from public.rooms where id = p_room_id;
  return jsonb_build_object(
    'edition', r.edition,
    'paid', public._room_has_pass(p_room_id),
    'players', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'pronoun', pronoun, 'ready', max_palier is not null, 'avatar', avatar_v2) order by seat)
                           from public.players where room_id = p_room_id and status = 'active'), '[]'::jsonb),
    'relation', case
      when (select count(*) from public.players where room_id = p_room_id and status = 'active' and relation is not null) < 2 then null
      when (select bool_and(relation = 'couple') from public.players where room_id = p_room_id and status = 'active') then 'couple'
      else 'pas_couple' end,
    'mine', jsonb_build_object('pronoun', me.pronoun, 'relation', me.relation, 'max_palier', me.max_palier, 'passe_commun', me.passe_commun),
    'current_palier', (select c.palier from public.catalog c where c.id = r.interaction_ids[r.current_index + 1])
  );
end $$;

revoke execute on function public.set_v2_avatar(uuid, text, text) from public;
grant execute on function public.set_v2_avatar(uuid, text, text) to anon, authenticated;
grant execute on function public.get_v2_profile(uuid, text) to anon, authenticated;
commit;
