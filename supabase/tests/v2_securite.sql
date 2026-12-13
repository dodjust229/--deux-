-- Recette de la migration 26 (cahier des charges v2, étape 1).
DO $v2$
DECLARE
  v_room uuid;
  v_room2 uuid;
  t1 text := repeat('h',64);
  t2 text := repeat('i',64);
  t3 text := repeat('j',64);
  t4 text := repeat('k',64);
  v_snap jsonb;
  v_ok boolean;
BEGIN
  -- 1. L'ancienne porte de lancement DUOS est fermée au public.
  IF has_function_privilege('anon', 'public.start_duo_game(uuid,text)', 'execute') THEN
    RAISE EXCEPTION 'start_duo_game reste ouvert au rôle anon';
  END IF;
  RAISE NOTICE 'PASS — start_duo_game fermé au rôle anon';

  -- 2. Rien des autres avant que les quatre aient répondu.
  INSERT INTO public.rooms(mode,status,current_index,interaction_ids,selected_level)
  VALUES ('duos','playing',0,ARRAY['p03'],3) RETURNING id INTO v_room;
  INSERT INTO public.players(room_id,seat,duo_no,nickname,avatar,token_hash,adult_consent,selected_categories)
  VALUES
    (v_room,1,1,'A1','masculin',encode(extensions.digest(t1,'sha256'),'hex'),true,ARRAY['profondeur']),
    (v_room,2,1,'A2','feminin',encode(extensions.digest(t2,'sha256'),'hex'),true,ARRAY['profondeur']),
    (v_room,3,2,'B1','masculin',encode(extensions.digest(t3,'sha256'),'hex'),true,ARRAY['profondeur']),
    (v_room,4,2,'B2','feminin',encode(extensions.digest(t4,'sha256'),'hex'),true,ARRAY['profondeur']);
  INSERT INTO public.duo_permissions(player_id, cross_participation, share_answers)
  SELECT id, true, true FROM public.players WHERE room_id=v_room;

  INSERT INTO public.duo_answers(room_id,interaction_id,player_id,answer,passed,visibility)
  SELECT v_room,'p03',id,'réponse '||seat,false,CASE WHEN seat=1 THEN 'duo' ELSE 'group' END
    FROM public.players WHERE room_id=v_room AND seat IN (1,3);

  v_snap := public.get_duo_snapshot(v_room,t2);
  IF (v_snap->>'revealed')::boolean THEN RAISE EXCEPTION 'Révélé trop tôt'; END IF;
  IF jsonb_array_length(v_snap->'answers') <> 0 THEN
    RAISE EXCEPTION 'Fuite avant révélation : %', v_snap->'answers';
  END IF;
  RAISE NOTICE 'PASS — aucune réponse duo ou groupe avant que les quatre aient répondu';

  INSERT INTO public.duo_answers(room_id,interaction_id,player_id,answer,passed,visibility)
  SELECT v_room,'p03',id,'réponse '||seat,false,'private'
    FROM public.players WHERE room_id=v_room AND seat IN (2,4);
  v_snap := public.get_duo_snapshot(v_room,t2);
  IF NOT (v_snap->>'revealed')::boolean THEN RAISE EXCEPTION 'Pas révélé après quatre réponses'; END IF;
  -- A2 voit : sa réponse, la réponse duo de A1 et la réponse groupe de B1 ; pas la privée de B2.
  IF jsonb_array_length(v_snap->'answers') <> 3 THEN
    RAISE EXCEPTION 'Après révélation, 3 réponses attendues : %', v_snap->'answers';
  END IF;
  RAISE NOTICE 'PASS — après révélation, seules les réponses partagées apparaissent';

  -- 3. Le vote « Rejouer » est exposé.
  IF v_snap->'replay' IS NULL OR (v_snap->'replay'->>'needed')::int <> 4 THEN
    RAISE EXCEPTION 'Vote Rejouer absent du snapshot DUOS';
  END IF;
  RAISE NOTICE 'PASS — vote Rejouer exposé (0/4)';

  -- 4. restart_game ne relance pas un salon DUOS.
  UPDATE public.rooms SET status='finished' WHERE id=v_room;
  BEGIN
    PERFORM public.restart_game(v_room,t1);
    RAISE EXCEPTION 'restart_game a relancé un salon DUOS';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'E_MODE%' THEN RAISE; END IF;
  END;
  RAISE NOTICE 'PASS — restart_game refuse un salon DUOS';

  -- 5. Un départ en pleine partie termine la partie DUOS.
  UPDATE public.rooms SET status='playing' WHERE id=v_room;
  PERFORM public.leave_room(v_room,t4);
  IF (SELECT status FROM public.rooms WHERE id=v_room) <> 'finished' THEN
    RAISE EXCEPTION 'La partie DUOS reste bloquée après un départ';
  END IF;
  RAISE NOTICE 'PASS — un départ termine la partie DUOS au lieu de la bloquer';
  DELETE FROM public.rooms WHERE id=v_room;

  -- 6. Le plancher explicite repart de zéro pour une nouvelle partie.
  INSERT INTO public.rooms(mode,status,current_index,interaction_ids,selected_level,current_level)
  VALUES ('couple','finished',0,ARRAY['p03'],4,4) RETURNING id INTO v_room2;
  IF (SELECT explicit_floor FROM public.rooms WHERE id=v_room2) <> 4 THEN
    RAISE EXCEPTION 'Plancher initial attendu à 4';
  END IF;
  UPDATE public.rooms SET status='waiting', interaction_ids='{}', selected_level=1, current_level=1 WHERE id=v_room2;
  IF (SELECT explicit_floor FROM public.rooms WHERE id=v_room2) <> 1 THEN
    RAISE EXCEPTION 'Le plancher explicite ne repart pas de zéro : %', (SELECT explicit_floor FROM public.rooms WHERE id=v_room2);
  END IF;
  -- En pleine partie, le plancher ne recule toujours pas.
  UPDATE public.rooms SET status='playing', interaction_ids=ARRAY['p03'], selected_level=4, current_level=4 WHERE id=v_room2;
  UPDATE public.rooms SET selected_level=1, current_level=1 WHERE id=v_room2;
  IF (SELECT explicit_floor FROM public.rooms WHERE id=v_room2) <> 4 THEN
    RAISE EXCEPTION 'Le plancher a reculé en pleine partie';
  END IF;
  RAISE NOTICE 'PASS — plancher remis à zéro entre deux parties, stable pendant la partie';
  DELETE FROM public.rooms WHERE id=v_room2;

  -- 7. Plus aucune option du catalogue ne suppose un passé sexuel commun.
  IF EXISTS (SELECT 1 FROM public.catalog
              WHERE options::text ILIKE '%après l''amour%' OR options::text ILIKE '%nous manque au lit%') THEN
    RAISE EXCEPTION 'Une option suppose encore un passé sexuel commun';
  END IF;
  RAISE NOTICE 'PASS — options p16 et f07 réécrites';
END
$v2$;

SELECT 'V2 SECURITE OK' AS resultat;
