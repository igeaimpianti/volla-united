create table vu_portal.games(mid uuid primary key references public.matches on delete cascade, live boolean not null, opponent text, day date, cat uuid);
create table vu_portal.trials(id uuid primary key default gen_random_uuid(), created timestamptz default now(), yr int, phone text, handled boolean default false);
create table vu_portal.features(id uuid primary key default gen_random_uuid(), kind text, title text, body text, url text, team text, created timestamptz default now());
revoke all on all tables in schema vu_portal from public,anon,authenticated;

create function public.vu_web_manage(action text default 'read', item uuid default null, payload jsonb default '{}') returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if not exists(select from public.profiles where id=auth.uid() and role='admin' and active and not must_change_password) then raise exception 'Accesso riservato'; end if;
 if action in ('live','calendar') then
 insert into vu_portal.games select id,action='live',opponent,match_date,category_id from public.matches where id=item and status in ('published','completed') and opponent=payload->>'opponent' and match_date::text=payload->>'day' and category_id::text=payload->>'cat'
 on conflict(mid) do update set live=excluded.live,opponent=excluded.opponent,day=excluded.day,cat=excluded.cat;
 if not found then raise exception 'Gara cambiata, riapri il pannello'; end if;
 elsif action='hide' then delete from vu_portal.games where mid=item;
 elsif action='done' then update vu_portal.trials set handled=true where id=item;
 elsif action='remove' then delete from vu_portal.features where id=item;
 elsif action='feature' then
 if coalesce(payload->>'kind','') not in ('Storia','Palmarès','Staff','Foto','Video','Partner','News') or coalesce(length(trim(payload->>'title')),0)=0 then raise exception 'Dati incompleti'; end if;
 insert into vu_portal.features(kind,title,body,url,team) values(payload->>'kind',left(payload->>'title',100),left(payload->>'body',500),left(payload->>'url',1600),left(payload->>'team',80));
 end if;
 return jsonb_build_object('games',(select jsonb_agg(jsonb_build_object('id',m.id,'day',m.match_date,'team',c.name,'cat',c.id,'opponent',m.opponent,'mode',case when g.live then 'live' when g.mid is not null then 'calendar' else 'hide' end) order by m.match_date desc) from public.matches m join public.categories c on c.id=m.category_id left join vu_portal.games g on g.mid=m.id and g.day=m.match_date and g.cat=c.id and g.opponent=m.opponent where m.status in ('published','completed') and (m.match_date>=current_date-45 or g.mid is not null)),
 'trials',(select jsonb_agg(t order by created desc) from vu_portal.trials t where not handled and created>now()-interval '30 days'),
 'features',(select jsonb_agg(f order by created desc) from vu_portal.features f),
 'teams',(select jsonb_agg(name order by name) from public.categories));
end $$;
revoke all on function public.vu_web_manage from public,anon,authenticated;
grant execute on function public.vu_web_manage to authenticated;

create function public.vu_web_trial(yr_in int, phone_in text) returns boolean language plpgsql security definer set search_path='' as $$
begin
 if yr_in is null or yr_in not between 2010 and 2022 or phone_in is null or phone_in !~ '^[+]?[0-9]{8,15}$' then raise exception 'Controlla i dati'; end if;
 perform pg_advisory_xact_lock(617318);
 delete from vu_portal.trials where created<now()-interval '30 days';
 if exists(select from vu_portal.trials where phone=phone_in and yr=yr_in and created>now()-interval '1 day') then return true; end if;
 if (select count(*) from vu_portal.trials where created>now()-interval '1 hour')>=50 then raise exception 'Riprova più tardi'; end if;
 insert into vu_portal.trials(yr,phone) values(yr_in,phone_in);
 return true;
end $$;
revoke all on function public.vu_web_trial from public;
grant execute on function public.vu_web_trial to anon,authenticated;

create function public.vu_web_feed() returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('features',(select jsonb_agg(to_jsonb(f)-'id' order by created desc) from vu_portal.features f),
 'games',(select jsonb_agg(jsonb_build_object('team',c.name,'day',m.match_date,'time',left(m.kick_off_time::text,5),'side',m.home_away,'opponent',g.opponent,
 'score',case when m.status='completed' and m.goals_for is not null and m.goals_against is not null then jsonb_build_array(m.goals_for,m.goals_against) end,
 'live',case when g.live and m.status='published' and m.match_date=(now() at time zone 'Europe/Rome')::date and b.saved>now()-interval '3 hours' and game->>'status' in ('run','paused') and exists(select from jsonb_array_elements(game->'events') e where e->>'kind'='start') then
 jsonb_build_object('period',game->>'period','status',game->>'status','base',game->>'base','start',game->>'start',
 'events',(select jsonb_agg(jsonb_build_object('kind',e->>'kind','period',e->>'period','t',e->>'t') order by i) from jsonb_array_elements(game->'events') with ordinality x(e,i) where e->>'kind' in ('start','goal','against'))) end)
 order by m.match_date,m.kick_off_time)
 from vu_portal.games g join public.matches m on g.mid=m.id and m.match_date=g.day and g.opponent=m.opponent and g.cat=m.category_id join public.categories c on c.id=g.cat left join vu_touchline.board b on b.mid=g.mid cross join lateral (select b.data->'games'->-1 game) q where m.status in ('published','completed') and (m.publish_at is null or m.publish_at<=now())))
$$;
revoke all on function public.vu_web_feed from public;
grant execute on function public.vu_web_feed to anon,authenticated;
select cron.schedule('vu_web_trial_retention','17 3 * * *', $job$delete from vu_portal.trials where created < now()-interval '30 days'$job$);
