create or replace function public.vu_parent_live_current(child_in uuid, match_in uuid default null)
returns jsonb
language sql stable security definer
set search_path = ''
as $live$
  select public.vu_parent_live(m.id) || jsonb_build_object(
    'match_id',m.id,'match_type',m.match_type,'match_opponent',m.opponent
  )
  from public.parent_players linked
  join public.profiles parent on parent.id=linked.parent_id
    and parent.role='parent' and parent.active and not parent.must_change_password
  join public.match_players callup on callup.player_id=linked.player_id
  join public.matches m on m.id=callup.match_id
  join vu_touchline.board b on b.mid=m.id
  cross join lateral (select b.data->'games'->-1 as game) g
  where linked.parent_id=(select auth.uid())
    and linked.player_id=child_in
    and (match_in is null or m.id=match_in)
    and m.status='published'
    and (m.match_date=(now() at time zone 'Europe/Rome')::date
         or (m.match_date=(now() at time zone 'Europe/Rome')::date-1
             and b.saved>now()-interval '6 hours'))
    and g.game->>'status' in ('run','paused','setup')
    and exists (
      select from jsonb_array_elements(case when jsonb_typeof(g.game->'events')='array'
        then g.game->'events' else '[]'::jsonb end) e where e->>'kind'='start'
    )
  order by case when g.game->>'status' in ('run','paused') then 0 else 1 end, b.saved desc, m.id
  limit 1
$live$;
revoke all on function public.vu_parent_live_current(uuid,uuid) from public, anon, authenticated;
grant execute on function public.vu_parent_live_current(uuid,uuid) to authenticated;

create or replace function public.vu_parent_live_family()
returns jsonb
language sql stable security definer
set search_path = ''
as $live$
  select coalesce(jsonb_agg(jsonb_build_object('child_id',link.player_id,'live',l.data)
      order by link.player_id), '[]'::jsonb)
  from public.parent_players link
  join public.profiles p on p.id=link.parent_id
    and p.role='parent' and p.active and not p.must_change_password
  cross join lateral (select public.vu_parent_live_current(link.player_id,null) data offset 0) l
  where link.parent_id=(select auth.uid()) and l.data is not null
$live$;
revoke all on function public.vu_parent_live_family() from public, anon, authenticated;
grant execute on function public.vu_parent_live_family() to authenticated;
