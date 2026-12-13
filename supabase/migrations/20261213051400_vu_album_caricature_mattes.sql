create table vu_website_internal.album_caricature_mattes (
  player_id uuid primary key references vu_website_internal.player_profile_caricatures(player_id) on delete cascade,
  image_digest text not null check (image_digest ~ '^[0-9a-f]{32}$'),
  matte text not null check (left(matte,23) = 'data:image/webp;base64,' and length(matte) between 40 and 85000)
);
alter table vu_website_internal.album_caricature_mattes enable row level security;
revoke all on vu_website_internal.album_caricature_mattes from public, anon, authenticated;

create function vu_app_portraits_private.read_album_caricature(p_player uuid)
returns jsonb language sql stable security definer set search_path to ''
as $$
  with allowed as materialized (
    select vu_app_portraits_private.read_caricature(p_player,true) as image
  )
  select jsonb_build_object('image',a.image,'matte',m.matte)
  from allowed a
  join vu_website_internal.album_caricature_mattes m
    on m.player_id=p_player and m.image_digest=md5(a.image)
  where (select auth.uid()) is not null and a.image is not null;
$$;
revoke all on function vu_app_portraits_private.read_album_caricature(uuid) from public, anon, authenticated;
grant execute on function vu_app_portraits_private.read_album_caricature(uuid) to authenticated;
create function public.vu_app_album_caricature(p_player uuid)
returns jsonb language sql stable security invoker set search_path to ''
as $$ select vu_app_portraits_private.read_album_caricature(p_player) $$;
revoke all on function public.vu_app_album_caricature(uuid) from public, anon, authenticated;
grant execute on function public.vu_app_album_caricature(uuid) to authenticated;
