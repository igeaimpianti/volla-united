create table vu_portal.public_coaches(person uuid primary key references public.profiles on delete cascade, label text not null);
revoke all on vu_portal.public_coaches from public,anon,authenticated;
insert into vu_portal.public_coaches
select p.id,case when full_name='Fiore Alessandro' then 'Alessandro Fiore' else full_name end from public.profiles p
where active and full_name in ('Ciro Igea','Fiore Alessandro','Giuseppe Santaniello','Antonio Cocchio','Antonio Leopoldo') and exists(select from public.coach_categories where user_id=p.id);
create function public.vu_web_staff() returns table(coach text,teams text[]) language sql stable security definer set search_path='' as $$
 select a.label,array_agg(distinct c.name order by c.name) from vu_portal.public_coaches a join public.profiles p on p.id=a.person and p.active join public.coach_categories x on x.user_id=p.id join public.categories c on c.id=x.category_id group by a.label order by a.label
$$;
revoke all on function public.vu_web_staff from public;
grant execute on function public.vu_web_staff to anon,authenticated;
