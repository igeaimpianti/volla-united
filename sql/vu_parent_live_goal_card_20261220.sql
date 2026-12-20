-- Only the scorer of the supplied current event, for a family already entitled to this live match.
-- A teammate's portrait must already be public/authorized. No storage paths or IDs are returned.
create or replace function public.vu_parent_live_goal_card(child_in uuid, match_in uuid, rev_in integer, event_in integer)
returns jsonb language plpgsql stable security definer set search_path = ''
as $card$
declare
  goal jsonb;
  scorer record;
  portrait text;
begin
  if auth.uid() is null or child_in is null or match_in is null or rev_in is null
     or event_in is null or event_in < 0
     or public.vu_parent_live_current(child_in,match_in)->>'match_id' is distinct from match_in::text
    then return null; end if;
  select (b.data->'games'->-1->'events')->event_in into goal
    from vu_touchline.board b where b.mid=match_in and b.rev=rev_in;
  if goal->>'kind' is distinct from 'goal' then return null; end if;
  if nullif(goal->>'id','') is null then
    return jsonb_build_object('surname','Autogol');
  end if;
  if (goal->>'id') !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then return null; end if;
  select p.id,p.last_name,p.jersey_number into scorer
    from public.match_players mp join public.players p on p.id=mp.player_id
    where mp.match_id=match_in and mp.player_id=(goal->>'id')::uuid;
  if not found then return null; end if;
  select h.image_data into portrait from public.vu_public_profile_portraits h where h.player_id=scorer.id;
  return jsonb_build_object('surname',scorer.last_name,'number',scorer.jersey_number,'portrait',portrait);
end
$card$;
revoke all on function public.vu_parent_live_goal_card(uuid,uuid,integer,integer) from public,anon,authenticated;
grant execute on function public.vu_parent_live_goal_card(uuid,uuid,integer,integer) to authenticated;
