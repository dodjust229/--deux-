-- Recette migration 32 : paiement éteint = 5 paliers ouverts ; allumé = palier 2 max sans pass.
DO $t$
DECLARE v_room uuid; t1 text := repeat('q',64); t2 text := repeat('r',64); v_max int;
BEGIN
  INSERT INTO public.rooms(mode,status) VALUES ('couple','waiting') RETURNING id INTO v_room;
  INSERT INTO public.players(room_id,seat,nickname,avatar,token_hash,adult_consent) VALUES
    (v_room,1,'Kevin','masculin',encode(extensions.digest(t1,'sha256'),'hex'),true),
    (v_room,2,'Awa','feminin',encode(extensions.digest(t2,'sha256'),'hex'),true);
  PERFORM public.set_v2_profile(v_room,t1,'il','couple',5,false);
  PERFORM public.set_v2_profile(v_room,t2,'elle','couple',5,false);
  IF NOT (public.get_v2_profile(v_room,t1)->>'paid')::boolean THEN RAISE EXCEPTION 'FAIL paiement éteint mais salon verrouillé'; END IF;
  PERFORM public.start_v2_game(v_room,t1);
  SELECT max(c.palier) INTO v_max FROM public.rooms r, unnest(r.interaction_ids) u(id) JOIN public.catalog c ON c.id=u.id WHERE r.id=v_room;
  IF v_max <> 5 THEN RAISE EXCEPTION 'FAIL paiement éteint : palier max % au lieu de 5', v_max; END IF;
  RAISE NOTICE 'PASS — paiement éteint : les 5 paliers sont ouverts';
  UPDATE public.qspicy_config SET enabled = true WHERE key = 'payments_enabled';
  IF (public.get_v2_profile(v_room,t1)->>'paid')::boolean THEN RAISE EXCEPTION 'FAIL paiement allumé sans pass mais salon ouvert'; END IF;
  RAISE NOTICE 'PASS — paiement allumé : sans pass, le salon reste verrouillé';
  UPDATE public.qspicy_config SET enabled = false WHERE key = 'payments_enabled';
  RAISE NOTICE 'V2 INTERRUPTEURS OK';
END $t$;
