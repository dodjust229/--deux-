-- Test migration 30 : colonnes vue unique + contraintes.
do $$
declare v_room uuid; v_player uuid; v_ok boolean := false;
begin
  select id into v_room from public.rooms limit 1;
  select id into v_player from public.players where room_id = v_room limit 1;
  if v_room is null then
    raise notice 'SKIP v2_photos (aucune salle de test)';
    return;
  end if;
  -- 1. vue unique 10 s acceptée
  insert into public.room_media(room_id, sender_player_id, recipient_player_ids, scope, object_path, mime_type, byte_size, view_mode, view_seconds)
  values (v_room, v_player, array[v_player], 'partner', 'test/a.jpg', 'image/jpeg', 10, 'unique', 10);
  raise notice 'PASS vue unique 10 s';
  -- 2. durée invalide refusée
  begin
    insert into public.room_media(room_id, sender_player_id, recipient_player_ids, scope, object_path, mime_type, byte_size, view_mode, view_seconds)
    values (v_room, v_player, array[v_player], 'partner', 'test/b.jpg', 'image/jpeg', 10, 'unique', 60);
  exception when check_violation then v_ok := true; end;
  if not v_ok then raise exception 'FAIL durée 60 s acceptée'; end if;
  raise notice 'PASS durée invalide refusée';
  -- 3. expiration au-delà de 24 h refusée
  v_ok := false;
  begin
    insert into public.room_media(room_id, sender_player_id, recipient_player_ids, scope, object_path, mime_type, byte_size, expires_at)
    values (v_room, v_player, array[v_player], 'partner', 'test/c.jpg', 'image/jpeg', 10, now() + interval '2 days');
  exception when check_violation then v_ok := true; end;
  if not v_ok then raise exception 'FAIL expiration 48 h acceptée'; end if;
  raise notice 'PASS expiration max 24 h';
  delete from public.room_media where object_path like 'test/%';
  raise notice 'V2 PHOTOS OK';
end $$;
