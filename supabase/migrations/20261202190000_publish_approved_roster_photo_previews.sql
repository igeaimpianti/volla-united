create table public.vu_roster_photo_approvals (
  player_id uuid primary key references public.players(id) on delete cascade
);
alter table public.vu_roster_photo_approvals enable row level security;
revoke all on public.vu_roster_photo_approvals from public, anon, authenticated;
grant select,insert,delete on public.vu_roster_photo_approvals to authenticated;
create policy vu_roster_approval_admin on public.vu_roster_photo_approvals
  for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

alter table public.player_photos
  add column roster_preview text,
  add column roster_preview_at timestamptz,
  add constraint vu_roster_preview_format check (
    (roster_preview is null and roster_preview_at is null)
    or (roster_preview is not null and roster_preview_at is not null
      and char_length(roster_preview) <= 50000
      and roster_preview ~ '^data:image/(webp|jpeg);base64,[A-Za-z0-9+/]+={0,2}$')
  );

create function public.vu_public_roster_previews(p_ids uuid[])
  returns table(player_id uuid, preview text)
  language sql stable security definer set search_path = ''
as $$
  select ph.player_id, ph.roster_preview
    from public.player_photos ph
    join public.vu_roster_photo_approvals a using (player_id)
    join public.players p on p.id=ph.player_id and p.active is true
    join storage.objects o on o.bucket_id='volla-player-photos' and o.name=ph.storage_path
   where cardinality(p_ids) between 1 and 40
     and ph.player_id = any (p_ids)
     and ph.roster_preview_at=ph.updated_at
     and ph.roster_preview is not null
$$;
revoke all on function public.vu_public_roster_previews(uuid[]) from public, anon, authenticated;
grant execute on function public.vu_public_roster_previews(uuid[]) to anon, authenticated;
grant delete on public.player_photos to authenticated;
create policy vu_player_photos_admin_delete on public.player_photos
  for delete to authenticated using ((select public.is_admin()));
