-- QSPICY — 26 : sécurité v2 (cahier des charges v2, étape 1).
-- À appliquer après 25. Additif, rejouable, aucune donnée supprimée.
--
-- 1. L'ancienne fonction start_duo_game(uuid,text) restait ouverte au rôle anon :
--    elle lançait une partie DUOS sans contrôle d'hôte ni de palier, donc sans
--    accord 18+ sur les cartes de palier 3 et 4. Le front utilise
--    start_duo_game_by_level ; l'ancienne porte est fermée.
-- 2. get_duo_snapshot envoyait les réponses « duo » et « groupe » des autres
--    joueurs avant que les quatre aient répondu. Elles ne partent plus qu'après
--    la révélation. Le vote « Rejouer à quatre » est de nouveau exposé.
-- 3. restart_game (salons à deux) ne relance plus un salon DUOS : la relance
--    DUOS passe obligatoirement par le vote à quatre de restart_duo_game,
--    qui remet aussi les accords 18+ à zéro.
-- 4. Quand un joueur quitte une partie DUOS en cours, la partie se termine
--    au lieu de rester bloquée en attente d'une quatrième réponse.
-- 5. Le plancher explicite repart de zéro quand une salle revient en attente :
--    une nouvelle partie en doux ne sert plus les cartes du palier 4 joué avant.
--    Les contrôles d'accord 18+ du lancement s'appliquent de nouveau.
-- 6. Carte p16 : l'option « Juste après l'amour » supposait un passé sexuel
--    commun. Carte f07 : idem pour « Ce qui nous manque au lit ».

-- ===== 1. Ancienne porte de lancement DUOS =====
do $close$
begin
  if to_regprocedure('public.start_duo_game(uuid,text)') is not null then
    execute 'revoke execute on function public.start_duo_game(uuid,text) from public, anon, authenticated';
  end if;
  if to_regprocedure('public._set_new_room_kind()') is not null then
    execute 'revoke execute on function public._set_new_room_kind() from public, anon, authenticated';
  end if;
end
$close$;

-- ===== 2. Snapshot DUOS : rien avant la révélation, vote de relance exposé =====
create or replace function public.get_duo_snapshot(p_room_id uuid, p_player_token text)
returns jsonb language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare me public.players; r public.rooms; v_players jsonb; v_messages jsonb; v_permissions jsonb;
  v_int text; v_my_answer text; v_revealed boolean; v_answers jsonb; v_all_cross boolean;
begin
  me:=public._player_for(p_room_id,p_player_token);
  select * into r from public.rooms where id=p_room_id;
  if r.mode<>'duos' then raise exception 'E_MODE: Salon non DUOS.'; end if;
  v_int:=case when r.status in ('playing','paused') then r.interaction_ids[r.current_index+1] end;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',p.id,'seat',p.seat,'duo_no',p.duo_no,'nickname',p.nickname,'avatar',p.avatar,
    'online',p.last_seen>now()-interval '30 seconds','adult_consent',p.adult_consent,
    'selected_categories',p.selected_categories,
    'cross_participation',coalesce(dp.cross_participation,false),
    'receive_media',coalesce(dp.receive_media,true)
  ) order by p.seat),'[]'::jsonb) into v_players
  from public.players p left join public.duo_permissions dp on dp.player_id=p.id
  where p.room_id=p_room_id and p.status='active';
  select count(*)=4 and bool_and(coalesce(dp.cross_participation,false))
    into v_all_cross from public.players p left join public.duo_permissions dp on dp.player_id=p.id
   where p.room_id=p_room_id and p.status='active';
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',m.id,'sender_player_id',m.sender_player_id,'space',m.space,
    'message_type',m.message_type,'body',m.body,'created_at',m.created_at
  ) order by m.created_at),'[]'::jsonb) into v_messages
  from (
    select m.* from public.duo_messages m
    where m.room_id=p_room_id
      and (
        (m.space='group' and coalesce((select cross_participation from public.duo_permissions where player_id=me.id),false) and coalesce(v_all_cross,false))
        or (me.duo_no=1 and m.space='duo_a')
        or (me.duo_no=2 and m.space='duo_b')
      )
      and (m.message_type='text' or coalesce((select receive_media from public.duo_permissions where player_id=me.id),true))
    order by m.created_at desc limit 100
  ) m;
  select jsonb_build_object(
    'cross_participation',coalesce(dp.cross_participation,false),
    'receive_media',coalesce(dp.receive_media,true),
    'share_answers',coalesce(dp.share_answers,false)
  ) into v_permissions from public.duo_permissions dp where dp.player_id=me.id;
  select answer into v_my_answer from public.duo_answers
   where room_id=p_room_id and interaction_id=v_int and player_id=me.id;
  select count(*)=4 and (select count(*)=4 from public.duo_answers where room_id=p_room_id and interaction_id=v_int)
    into v_revealed from public.players where room_id=p_room_id and status='active';
  select coalesce(jsonb_agg(jsonb_build_object(
    'player_id',a.player_id,'answer',a.answer,'passed',a.passed,'visibility',a.visibility
  ) order by p.seat),'[]'::jsonb) into v_answers
  from public.duo_answers a join public.players p on p.id=a.player_id
  where a.room_id=p_room_id and a.interaction_id=v_int
    and (a.player_id=me.id or a.passed
         or (coalesce(v_revealed,false)
             and ((a.visibility='duo' and p.duo_no=me.duo_no) or (a.visibility='group' and v_all_cross))));
  return jsonb_build_object(
    'room',jsonb_build_object('id',r.id,'mode',r.mode,'room_kind',r.room_kind,'status',r.status,'current_index',r.current_index,
      'total',cardinality(r.interaction_ids),'adult_enabled',r.adult_enabled),
    'players',v_players,'my_player_id',me.id,'my_seat',me.seat,'my_duo_no',me.duo_no,
    'my_consent',me.adult_consent,'my_categories',me.selected_categories,
    'interaction_id',v_int,'interaction_options',(select options from public.catalog where id=v_int),'my_answer',v_my_answer,'revealed',coalesce(v_revealed,false),
    'answers',v_answers,'i_acked',me.ack_index>=r.current_index,
    'other_acked',(select count(*)=4 from public.players p where p.room_id=p_room_id and p.status='active' and p.ack_index>=r.current_index),
    'permissions',coalesce(v_permissions,'{}'::jsonb),'messages',v_messages,
    'replay',jsonb_build_object(
      'votes',(select count(*) from public.players where room_id=p_room_id and status='active' and replay_vote),
      'needed',4,'mine',coalesce(me.replay_vote,false))
  );
end $$;

revoke execute on function public.get_duo_snapshot(uuid,text) from public, authenticated;
grant execute on function public.get_duo_snapshot(uuid,text) to anon;

-- ===== 3. restart_game réservé aux salons à deux =====
create or replace function public.restart_game(p_room_id uuid, p_player_token text)
returns boolean
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare me public.players;
begin
  me := public._player_for(p_room_id, p_player_token);
  if (select mode from public.rooms where id = p_room_id) = 'duos' then
    raise exception 'E_MODE: Un salon DUOS se relance par le vote des quatre joueurs.';
  end if;
  perform 1 from public.rooms where id = p_room_id and status = 'finished' for update;
  if not found then return false; end if;
  delete from public.answers where room_id = p_room_id;
  update public.players set ack_index = -1 where room_id = p_room_id;
  update public.rooms
     set status = 'waiting',
         current_index = 0,
         interaction_ids = '{}',
         adult_enabled = false,
         current_level = greatest(1, least(4, coalesce(selected_level, 1))),
         updated_at = now(),
         last_activity = now()
   where id = p_room_id;
  return true;
end $$;

revoke execute on function public.restart_game(uuid,text) from public, authenticated;
grant execute on function public.restart_game(uuid,text) to anon;

-- ===== 4. Départ d'un joueur DUOS en pleine partie =====
create or replace function public.leave_room(p_room_id uuid, p_player_token text)
returns boolean language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare me public.players; r public.rooms;
begin
  me := public._player_for(p_room_id,p_player_token);
  select * into r from public.rooms where id = p_room_id for update;
  update public.players set status='left', replay_vote=false where id=me.id;
  if r.mode = 'duos' and r.status in ('playing','paused') then
    update public.rooms set status='finished', updated_at=now(), last_activity=now() where id=p_room_id;
  end if;
  perform public._sync_adult(p_room_id);
  return true;
end $$;

revoke execute on function public.leave_room(uuid,text) from public, authenticated;
grant execute on function public.leave_room(uuid,text) to anon;

-- ===== 5. Le plancher explicite repart de zéro à chaque nouvelle partie =====
create or replace function public._sync_explicit_floor()
returns trigger
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_prev integer;
  v_wanted integer;
begin
  v_prev := case when tg_op = 'UPDATE' then coalesce(old.explicit_floor, 1) else 1 end;

  -- Retour en attente avec un paquet vide : c'est une nouvelle partie.
  -- On repart du palier choisi ; le lancement revérifie l'accord 18+.
  if tg_op = 'UPDATE' and new.status = 'waiting'
     and coalesce(cardinality(new.interaction_ids), 0) = 0 then
    v_prev := 1;
  end if;

  v_wanted := greatest(
    coalesce(new.selected_level, 1),
    coalesce(new.current_level, 1),
    coalesce((
      select max(c.explicit_rank)
        from public.catalog c
       where c.id = any(coalesce(new.interaction_ids, '{}'::text[]))
    ), 1)
  );

  new.explicit_floor := greatest(v_prev, least(4, v_wanted));
  return new;
end $$;

revoke execute on function public._sync_explicit_floor() from public, anon, authenticated;

-- ===== 6. Cartes qui supposaient un passé sexuel commun =====
update public.catalog
   set options = '["Dans le noir, sans me voir","Collé·e contre moi, à voix basse","Par messages, à distance","En plein jour, face à face"]'::jsonb
 where id = 'p16';
update public.catalog
   set options = '["Ce qui me manque pour me lâcher","Un fantasme qu''on n''a jamais dit","Ce qu''on aimerait essayer à trois… ou pas du tout","Ce que je ne veux jamais faire"]'::jsonb
 where id = 'f07';
