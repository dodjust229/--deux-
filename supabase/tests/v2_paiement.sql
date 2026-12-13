-- Recette de la migration 29 (pass payants v2).
DO $pay$
DECLARE
  v_room uuid;
  t1 text := repeat('p',64);
  t2 text := repeat('r',64);
  v_user uuid := gen_random_uuid();
  v_pay uuid;
  v_ids text[];
  v_max integer;
BEGIN
  INSERT INTO public.rooms(mode,status) VALUES ('couple','waiting') RETURNING id INTO v_room;
  INSERT INTO public.players(room_id,seat,nickname,avatar,token_hash,adult_consent) VALUES
    (v_room,1,'Kevin','masculin',encode(extensions.digest(t1,'sha256'),'hex'),true),
    (v_room,2,'Awa','feminin',encode(extensions.digest(t2,'sha256'),'hex'),true);
  PERFORM public.set_v2_profile(v_room,t1,'il','couple',5,false);
  PERFORM public.set_v2_profile(v_room,t2,'elle','couple',4,false);

  -- 1. Sans pass : gratuit jusqu'au palier 2.
  PERFORM public.start_v2_game(v_room,t1);
  SELECT interaction_ids INTO v_ids FROM public.rooms WHERE id=v_room;
  SELECT max(c.palier) INTO v_max FROM public.catalog c WHERE c.id = ANY(v_ids);
  IF v_max <> 2 OR (SELECT v2_paid FROM public.rooms WHERE id=v_room) THEN
    RAISE EXCEPTION 'Sans pass, le paquet monte à % (attendu 2)', v_max;
  END IF;
  RAISE NOTICE 'PASS — sans pass, la partie s''arrête au palier 2';

  -- 2. Un anonyme ne peut pas rattacher de pass, et les tables de paiement sont fermées.
  IF has_function_privilege('anon','public.link_pass_to_room(uuid,text)','execute') THEN
    RAISE EXCEPTION 'link_pass_to_room ouvert au rôle anon';
  END IF;
  IF has_table_privilege('anon','public.qspicy_passes','select') OR has_table_privilege('authenticated','public.qspicy_passes','insert') THEN
    RAISE EXCEPTION 'Tables de pass trop ouvertes';
  END IF;
  RAISE NOTICE 'PASS — pass et paiements fermés en écriture côté client';

  -- 3. Un seul paie, les deux jouent : le pass d'Awa débloque la limite commune (4).
  INSERT INTO auth.users(id,email,email_confirmed_at) VALUES (v_user,'awa@example.test',now());
  INSERT INTO public.qspicy_payments(user_id,idempotency_key,plan,amount,status)
    VALUES (v_user,gen_random_uuid(),'soiree',300,'approved') RETURNING id INTO v_pay;
  INSERT INTO public.qspicy_passes(user_id,payment_id,plan,expires_at) VALUES (v_user,v_pay,'soiree',now()+interval '24 hours');
  PERFORM set_config('request.jwt.claim.sub', v_user::text, true);
  PERFORM set_config('request.jwt.claims', '{"is_anonymous":false}', true);
  IF NOT (public.link_pass_to_room(v_room,t2)->>'paid')::boolean THEN RAISE EXCEPTION 'Pass non reconnu'; END IF;
  UPDATE public.rooms SET status='waiting', interaction_ids='{}', current_index=0, played_interaction_ids='{}' WHERE id=v_room;
  PERFORM public.start_v2_game(v_room,t1);
  SELECT interaction_ids INTO v_ids FROM public.rooms WHERE id=v_room;
  SELECT max(c.palier) INTO v_max FROM public.catalog c WHERE c.id = ANY(v_ids);
  IF v_max <> 4 THEN RAISE EXCEPTION 'Avec pass, le paquet monte à % (attendu 4)', v_max; END IF;
  RAISE NOTICE 'PASS — le pass d''un seul joueur débloque la limite commune';

  -- 4. Un pass expiré ne compte plus.
  UPDATE public.qspicy_passes SET starts_at = now()-interval '2 days', expires_at = now()-interval '1 hour' WHERE payment_id=v_pay;
  IF public._room_has_pass(v_room) THEN RAISE EXCEPTION 'Pass expiré encore actif'; END IF;
  RAISE NOTICE 'PASS — un pass expiré ne débloque plus rien';

  -- 5. Grille de prix.
  IF (SELECT amount FROM public._pass_plan('soiree')) <> 300 OR (SELECT amount FROM public._pass_plan('mois')) <> 1500
     OR (SELECT amount FROM public._pass_plan('annee')) <> 7500 OR EXISTS (SELECT 1 FROM public._pass_plan('a_vie')) THEN
    RAISE EXCEPTION 'Grille de prix inattendue';
  END IF;
  RAISE NOTICE 'PASS — grille 300 / 1 500 / 7 500 FCFA, pas d''offre à vie';
  RAISE NOTICE 'V2 PAIEMENT OK';
END
$pay$;
