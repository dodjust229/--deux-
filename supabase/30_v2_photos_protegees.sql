-- QSPICY v2 · Photos protégées (étape 3). À appliquer après 29.
-- Vue unique : la photo s'ouvre une fois, pendant 10 ou 30 secondes, puis elle est supprimée du serveur.
-- Les liens signés durent désormais 30 secondes (fonction qspicy-room-media).
begin;
alter table public.room_media add column if not exists view_mode text not null default 'normal';
alter table public.room_media add column if not exists view_seconds integer;
alter table public.room_media add column if not exists viewed_at timestamptz;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'room_media_view_mode_check') then
    alter table public.room_media add constraint room_media_view_mode_check
      check (view_mode in ('normal','unique') and (view_mode = 'normal' or view_seconds in (10,30)));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'room_media_expiry_max_24h') then
    alter table public.room_media add constraint room_media_expiry_max_24h
      check (expires_at <= created_at + interval '24 hours') not valid;
  end if;
end $$;
create index if not exists room_media_viewed_idx on public.room_media(viewed_at) where view_mode = 'unique';
commit;
