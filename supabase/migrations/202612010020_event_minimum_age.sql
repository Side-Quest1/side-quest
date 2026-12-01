begin;
alter table public.activities add column minimum_age integer not null default 16 check (minimum_age between 16 and 100);
grant insert(minimum_age) on public.activities to authenticated;

create function sidequest_private.current_age(who uuid) returns integer
language sql stable security definer set search_path='' as $$
  select extract(year from age((now() at time zone 'Asia/Kolkata')::date,birth_date))::int
  from sidequest_private.age_checks where user_id=who
$$;
-- Keep the older hosting checks on the same local calendar as quest eligibility.
create or replace function sidequest_private.cohort(who uuid) returns integer
language sql stable security definer set search_path='' as $$
  select case when sidequest_private.current_age(who)>=18 then 18
              when sidequest_private.current_age(who)>=16 then 16 end
$$;

create function public.save_birth_date(birth_date date) returns void
language plpgsql security definer set search_path='' as $$
declare actor uuid := auth.uid(); years integer;
begin
  if actor is null then raise exception 'Sign in is required'; end if;
  years := extract(year from age((now() at time zone 'Asia/Kolkata')::date,birth_date))::int;
  if years is null or years < 16 or years > 120 then raise exception 'SideQuest requires an age of at least 16. Enter a valid date of birth.'; end if;
  -- Acquire the user's DOB row before checking memberships, including first saves.
  -- Join/approval and minimum-age edits take a shared lock on the same row.
  insert into sidequest_private.age_checks as c(user_id,birth_date) values(actor,birth_date)
    on conflict(user_id) do update set checked_at=c.checked_at;
  if exists(select 1 from public.participations p join public.activities a on a.id=p.activity_id
    where p.user_id=actor and p.status in ('pending','accepted') and a.state='open' and a.minimum_age>years)
    then raise exception 'This date does not meet the minimum age of one of your active quests'; end if;
  update sidequest_private.age_checks c set birth_date=save_birth_date.birth_date,checked_at=now() where c.user_id=actor;
end $$;
revoke all on function public.save_birth_date(date) from public,anon;
grant execute on function public.save_birth_date(date) to authenticated;
create function public.my_birth_date() returns date
language sql stable security definer set search_path='' as $$
  select birth_date from sidequest_private.age_checks where user_id=auth.uid()
$$;
revoke all on function public.my_birth_date() from public,anon;
grant execute on function public.my_birth_date() to authenticated;
-- Old clients can save a DOB, but no client can approve another person's age.
create or replace function public.submit_age_verification(birth_date date) returns text
language plpgsql security definer set search_path='' as $$
begin perform public.save_birth_date(birth_date); return 'saved'; end $$;
revoke all on function public.pending_age_verifications(),public.review_age_verification(uuid,text) from authenticated;
create or replace function public.my_age_status() returns integer
language sql stable security definer set search_path='' as $$ select sidequest_private.current_age(auth.uid()) $$;

create or replace function sidequest_private.compatible(other_id uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select sidequest_private.current_age(auth.uid())>=16 and sidequest_private.current_age(other_id)>=16
    and not exists(select 1 from public.user_blocks where
      (blocker=auth.uid() and blocked=other_id) or (blocker=other_id and blocked=auth.uid()))
$$;
create or replace function sidequest_private.can_view(q uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.activities a where a.id=q and sidequest_private.compatible(a.host_id)
    and (a.host_id=auth.uid() or (sidequest_private.current_age(auth.uid())>=a.minimum_age
      and sidequest_private.group_allows(q,auth.uid()) and (a.visibility='public' or exists(
      select 1 from public.activity_invites i where i.activity_id=q and i.recipient=auth.uid())))))
$$;
create function sidequest_private.enforce_minimum_age() returns trigger
language plpgsql security definer set search_path='' as $$
declare required_age integer; saved_birth_date date;
begin
  if new.status in ('pending','accepted') then
    select minimum_age into required_age from public.activities where id=new.activity_id for update;
    select birth_date into saved_birth_date from sidequest_private.age_checks where user_id=new.user_id for share;
    if coalesce(extract(year from age((now() at time zone 'Asia/Kolkata')::date,saved_birth_date))::int,0)<required_age then
      raise exception 'This quest requires age % or older',required_age;
    end if;
  end if;
  return new;
end $$;
create trigger enforce_minimum_age before insert or update of status on public.participations
  for each row execute function sidequest_private.enforce_minimum_age();
create function sidequest_private.check_minimum_age_edit() returns trigger
language plpgsql security definer set search_path='' as $$
declare participant record;
begin
  for participant in select c.birth_date from sidequest_private.age_checks c
    join public.participations p on p.user_id=c.user_id
    where p.activity_id=new.id and p.status in ('pending','accepted') order by c.user_id for share of c
  loop
    if extract(year from age((now() at time zone 'Asia/Kolkata')::date,participant.birth_date))::int<new.minimum_age then
      raise exception 'Minimum age exceeds the age of an existing participant';
    end if;
  end loop;
  return new;
end $$;
create trigger check_minimum_age_edit before update of minimum_age on public.activities
  for each row execute function sidequest_private.check_minimum_age_edit();
create or replace function public.update_activity_details(q uuid, changes jsonb) returns void language plpgsql security definer set search_path='' as $$
begin
  perform public.edit_activity(q,changes->>'title',changes->>'description',changes->>'area',(changes->>'capacity')::int,
    (changes->>'starts_at')::timestamptz,(changes->>'ends_at')::timestamptz,changes->>'category',(changes->>'cost_inr')::numeric,changes->>'join_mode');
  update public.activities set activity_type=changes->>'activity_type',requirements=coalesce(changes->>'requirements',''),
    type_notes=coalesce(changes->>'type_notes',''), team_size=(changes->>'team_size')::int,
    latitude=(changes->>'latitude')::numeric,longitude=(changes->>'longitude')::numeric,
    minimum_age=coalesce((changes->>'minimum_age')::int,minimum_age) where id=q;
end $$;
revoke all on function sidequest_private.current_age(uuid),sidequest_private.enforce_minimum_age(),sidequest_private.check_minimum_age_edit() from public,anon,authenticated;
notify pgrst,'reload schema';
commit;
