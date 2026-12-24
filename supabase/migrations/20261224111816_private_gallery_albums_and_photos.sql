create table public.vu_gallery_albums (
 id uuid primary key default gen_random_uuid(),
 title text not null check(length(trim(title)) between 1 and 120),
 description text not null default '' check(length(description)<=1200),
 category text not null default 'Academy' check(length(trim(category)) between 1 and 80),
 event_date date not null default current_date,
 published boolean not null default false,
 created_at timestamptz not null default now()
);
create table public.vu_gallery_photos (
 id uuid primary key default gen_random_uuid(),
 album_id uuid not null references public.vu_gallery_albums(id) on delete cascade,
 object_path text not null unique check(object_path=album_id::text||'/'||id::text||'.jpg'),
 published boolean not null default false,
 is_cover boolean not null default false,
 created_at timestamptz not null default now()
);
create index vu_gallery_photos_album_idx on public.vu_gallery_photos(album_id,published,created_at);
create unique index vu_gallery_cover_idx on public.vu_gallery_photos(album_id) where is_cover;
create index vu_gallery_albums_public_idx on public.vu_gallery_albums(published,event_date desc);
alter table public.vu_gallery_albums enable row level security;
alter table public.vu_gallery_photos enable row level security;
revoke all on public.vu_gallery_albums,public.vu_gallery_photos from anon,authenticated;
grant select on public.vu_gallery_albums,public.vu_gallery_photos to anon,authenticated;
grant insert,update,delete on public.vu_gallery_albums,public.vu_gallery_photos to authenticated;
create policy vu_gallery_albums_public_read on public.vu_gallery_albums for select to anon,authenticated using (published);
create policy vu_gallery_albums_admin_all on public.vu_gallery_albums for all to authenticated
 using (exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='admin' and p.active))
 with check (exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='admin' and p.active));
create policy vu_gallery_photos_public_read on public.vu_gallery_photos for select to anon,authenticated using (
 published and exists(select 1 from public.vu_gallery_albums a where a.id=album_id and a.published));
create policy vu_gallery_photos_admin_all on public.vu_gallery_photos for all to authenticated
 using (exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='admin' and p.active))
 with check (exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='admin' and p.active));
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values('volla-gallery','volla-gallery',false,2097152,array['image/jpeg']);
create policy vu_gallery_storage_public_read on storage.objects for select to anon,authenticated using (
 bucket_id='volla-gallery' and exists(select 1 from public.vu_gallery_photos ph join public.vu_gallery_albums a on a.id=ph.album_id where ph.object_path=objects.name and ph.published and a.published));
create policy vu_gallery_storage_admin_read on storage.objects for select to authenticated using (
 bucket_id='volla-gallery' and exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='admin' and p.active));
create policy vu_gallery_storage_admin_insert on storage.objects for insert to authenticated with check (
 bucket_id='volla-gallery' and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$' and exists(select 1 from public.vu_gallery_albums a where a.id::text=split_part(objects.name,'/',1))
 and exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='admin' and p.active));
create policy vu_gallery_storage_admin_delete on storage.objects for delete to authenticated using (
 bucket_id='volla-gallery' and exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='admin' and p.active));
create view public.vu_gallery_album_cards with (security_invoker=true) as
 select a.*, (select count(*) from public.vu_gallery_photos p where p.album_id=a.id) photo_count, 
 (select p.object_path from public.vu_gallery_photos p where p.album_id=a.id order by p.is_cover desc,p.created_at,p.id limit 1) cover_path
 from public.vu_gallery_albums a;
grant select on public.vu_gallery_album_cards to anon,authenticated;
create function public.vu_gallery_publish(album_in uuid) returns void language plpgsql security invoker set search_path='' as $$
begin
 if not exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='admin' and p.active) then raise exception 'Accesso riservato'; end if;
 if not exists(select 1 from public.vu_gallery_photos p where p.album_id=album_in) then raise exception 'Aggiungi almeno una foto'; end if;
 if exists(select 1 from public.vu_gallery_photos p where p.album_id=album_in and not exists(select 1 from storage.objects o where o.bucket_id='volla-gallery' and o.name=p.object_path)) then raise exception 'Una foto non è disponibile'; end if;
 update public.vu_gallery_photos set published=true where album_id=album_in and not published;
 update public.vu_gallery_albums set published=true where id=album_in;
end $$;
revoke all on function public.vu_gallery_publish(uuid) from public,anon;
grant execute on function public.vu_gallery_publish(uuid) to authenticated;
create function public.vu_gallery_cover(album_in uuid,photo_in uuid) returns void language plpgsql security invoker set search_path='' as $$
begin
 if not exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='admin' and p.active) then raise exception 'Accesso riservato'; end if;
 if not exists(select 1 from public.vu_gallery_photos p where p.id=photo_in and p.album_id=album_in) then raise exception 'Foto non disponibile'; end if;
 update public.vu_gallery_photos set is_cover=false where album_id=album_in and is_cover;
 update public.vu_gallery_photos set is_cover=true where id=photo_in and album_id=album_in;
end $$;
revoke all on function public.vu_gallery_cover(uuid,uuid) from public,anon;
grant execute on function public.vu_gallery_cover(uuid,uuid) to authenticated;
