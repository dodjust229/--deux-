-- Recette des migrations 27 et 28 (cœur À Deux v2).
DO $v2$
DECLARE
  v_room uuid;
  t1 text := repeat('m',64);
  t2 text := repeat('n',64);
  v_ids text[];
  v_prof jsonb;
  v_pal integer[];
  v_res jsonb;
  v_err text;
  v_one integer;
BEGIN
  INSERT INTO public.rooms(mode,status) VALUES ('couple','waiting') RETURNING id INTO v_room;
  INSERT INTO public.players(room_id,seat,nickname,avatar,token_hash,adult_consent) VALUES
    (v_room,1,'Kevin','masculin',encode(extensions.digest(t1,'sha256'),'hex'),true),
    (v_room,2,'Awa','feminin',encode(extensions.digest(t2,'sha256'),'hex'),true);

  -- 1. Pas de lancement sans profils complets.
  BEGIN
    PERFORM public.start_v2_game(v_room,t1);
    RAISE EXCEPTION 'lancé sans profil';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE 'E_PROFILE%' THEN RAISE; END IF;
  END;
  RAISE NOTICE 'PASS — profil obligatoire avant le lancement';

  -- 2. Limites secrètes 5 et 3 : le paquet monte de 1 à 3 et ne dépasse jamais 3.
  PERFORM public.set_v2_profile(v_room,t1,'il','couple',5,false);
  PERFORM public.set_v2_profile(v_room,t2,'elle','pas_couple',3,true);
  v_prof := public.get_v2_profile(v_room,t2);
  IF v_prof->'mine'->>'max_palier' <> '3' OR v_prof::text LIKE '%"max_palier": 5%' THEN
    RAISE EXCEPTION 'Fuite de la limite de l''autre : %', v_prof;
  END IF;
  IF v_prof->>'relation' <> 'pas_couple' THEN RAISE EXCEPTION 'Statut commun faux : %', v_prof->>'relation'; END IF;
  RAISE NOTICE 'PASS — chacun ne voit que ses propres réglages secrets';

  PERFORM public.start_v2_game(v_room,t1);
  SELECT interaction_ids INTO v_ids FROM public.rooms WHERE id=v_room;
  SELECT array_agg(c.palier ORDER BY o) INTO v_pal FROM unnest(v_ids) WITH ORDINALITY u(id,o) JOIN public.catalog c ON c.id=u.id;
  IF cardinality(v_ids) <> 20 THEN RAISE EXCEPTION 'Paquet de % cartes au lieu de 20', cardinality(v_ids); END IF;
  IF v_pal[1] <> 1 OR v_pal[7] <> 2 OR v_pal[13] <> 3 OR (SELECT max(x) FROM unnest(v_pal) x) <> 3 THEN
    RAISE EXCEPTION 'Montée incorrecte : %', v_pal;
  END IF;
  RAISE NOTICE 'PASS — montée 1 → 3 par blocs de 6, plafonnée à la plus basse limite';

  -- 3. Statut « pas en couple » (un seul suffit) et passé commun refusé par l'un des deux.
  IF EXISTS (SELECT 1 FROM unnest(v_ids) u(id) JOIN public.catalog c ON c.id=u.id
              WHERE c.public_cible='couple' OR c.passe_commun) THEN
    RAISE EXCEPTION 'Carte couple ou passé commun dans un paquet pas en couple';
  END IF;
  RAISE NOTICE 'PASS — aucune carte « couple » ni « passé commun » hors accord';

  -- 4. On redescend : la suite repart d'un palier plus bas.
  UPDATE public.rooms SET current_index=13 WHERE id=v_room;
  v_res := public.v2_climb(v_room,t2,'redescendre');
  SELECT interaction_ids INTO v_ids FROM public.rooms WHERE id=v_room;
  SELECT c.palier INTO v_one FROM public.catalog c WHERE c.id=v_ids[15];
  IF (v_res->>'palier')::int <> 2 OR v_one <> 2 THEN RAISE EXCEPTION 'Redescente incorrecte : % / %', v_res, v_one; END IF;
  IF (SELECT count(*) FROM unnest(v_ids) x) <> (SELECT count(DISTINCT x) FROM unnest(v_ids) x) THEN
    RAISE EXCEPTION 'Carte répétée après redescente';
  END IF;
  RAISE NOTICE 'PASS — « On redescend » reconstruit la suite sans répéter de carte';

  -- 5. On reste là : 6 cartes de plus au palier actuel.
  v_res := public.v2_climb(v_room,t1,'rester');
  SELECT interaction_ids INTO v_ids FROM public.rooms WHERE id=v_room;
  IF (SELECT count(*) FROM unnest(v_ids[15:20]) u(id) JOIN public.catalog c ON c.id=u.id WHERE c.palier=3) <> 6 THEN
    RAISE EXCEPTION 'On reste là ne garde pas le palier';
  END IF;
  RAISE NOTICE 'PASS — « On reste là » garde le palier actuel';

  -- 6. Couple des deux côtés + passé commun confirmé par les deux : ces cartes deviennent possibles.
  UPDATE public.rooms SET status='waiting', interaction_ids='{}', current_index=0, played_interaction_ids='{}' WHERE id=v_room;
  PERFORM public.set_v2_profile(v_room,t1,'il','couple',5,true);
  PERFORM public.set_v2_profile(v_room,t2,'elle','couple',5,true);
  PERFORM public.start_v2_game(v_room,t1);
  IF (SELECT v2_public FROM public.rooms WHERE id=v_room) <> 'couple' OR NOT (SELECT v2_passe FROM public.rooms WHERE id=v_room) THEN
    RAISE EXCEPTION 'Accord couple / passé commun non retenu';
  END IF;
  RAISE NOTICE 'PASS — accord couple et passé commun retenus quand les deux le confirment';

  -- 7. Les fonctions internes restent fermées.
  IF has_function_privilege('anon','public._v2_build_deck(integer,integer,integer,text,boolean,text[])','execute') THEN
    RAISE EXCEPTION '_v2_build_deck ouvert au rôle anon';
  END IF;
  RAISE NOTICE 'PASS — constructeur de paquet fermé au public';
  RAISE NOTICE 'V2 COEUR OK';
END
$v2$;
