begin;
-- Account admission uses today's local date. Quest eligibility uses the
-- calendar date of starts_at in the same launch timezone.
create function sidequest_private.event_age(dob date, starts timestamptz) returns integer
language sql immutable strict set search_path='' as $$
  select extract(year from age((starts at time zone 'Asia/Kolkata')::date,dob))::int
$$;
revoke all on function sidequest_private.event_age(date,timestamptz) from public,anon,authenticated;

create or replace function public.save_birth_date(birth_date date) returns void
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
    where p.user_id=actor and p.status in ('pending','accepted') and a.state='open' and a.minimum_age>sidequest_private.event_age(save_birth_date.birth_date,a.starts_at))
    then raise exception 'This date does not meet the minimum age of one of your active quests'; end if;
  update sidequest_private.age_checks c set birth_date=save_birth_date.birth_date,checked_at=now() where c.user_id=actor;
end $$;

create or replace function sidequest_private.can_view(q uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.activities a where a.id=q and sidequest_private.compatible(a.host_id)
    and (a.host_id=auth.uid() or ((select sidequest_private.event_age(c.birth_date,a.starts_at)
      from sidequest_private.age_checks c where c.user_id=auth.uid())>=a.minimum_age
      and sidequest_private.group_allows(q,auth.uid()) and (a.visibility='public' or exists(
      select 1 from public.activity_invites i where i.activity_id=q and i.recipient=auth.uid())))))
$$;
create or replace function sidequest_private.enforce_minimum_age() returns trigger
language plpgsql security definer set search_path='' as $$
declare required_age integer; saved_birth_date date; event_start timestamptz;
begin
  if new.status in ('pending','accepted') then
    select minimum_age,starts_at into required_age,event_start from public.activities where id=new.activity_id for update;
    select birth_date into saved_birth_date from sidequest_private.age_checks where user_id=new.user_id for share;
    if coalesce(sidequest_private.event_age(saved_birth_date,event_start),0)<required_age then
      raise exception 'This quest requires age % or older',required_age;
    end if;
  end if;
  return new;
end $$;

create or replace function sidequest_private.check_minimum_age_edit() returns trigger
language plpgsql security definer set search_path='' as $$
declare participant record;
begin
  for participant in select c.birth_date from sidequest_private.age_checks c
    join public.participations p on p.user_id=c.user_id
    where p.activity_id=new.id and p.status in ('pending','accepted') order by c.user_id for share of c
  loop
    if sidequest_private.event_age(participant.birth_date,new.starts_at)<new.minimum_age then
      raise exception 'Minimum age exceeds the age of an existing participant';
    end if;
  end loop;
  return new;
end $$;
create or replace trigger check_minimum_age_edit before update of minimum_age,starts_at on public.activities
  for each row execute function sidequest_private.check_minimum_age_edit();

-- Set start time and minimum age together so the trigger sees the final rules.
create or replace function public.update_activity_details(q uuid, changes jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare a public.activities; new_start timestamptz := (changes->>'starts_at')::timestamptz;
  new_capacity integer := (changes->>'capacity')::integer;
begin
  select * into a from public.activities where id=q for update;
  if a.id is null or auth.uid() is distinct from a.host_id or sidequest_private.cohort(auth.uid()) is null then
    raise exception 'Host required';
  end if;
  if a.state<>'open' or a.starts_at<=now() or new_start<=now() then
    raise exception 'Activity can no longer be rescheduled';
  end if;
  if new_capacity < (select count(*) from public.participations where activity_id=q and status='accepted') then
    raise exception 'Capacity is below current membership';
  end if;
  update public.activities set
    title=changes->>'title', description=changes->>'description', area=changes->>'area',
    capacity=new_capacity, starts_at=new_start, ends_at=(changes->>'ends_at')::timestamptz,
    category=changes->>'category', cost_inr=(changes->>'cost_inr')::numeric, join_mode=changes->>'join_mode',
    activity_type=changes->>'activity_type', requirements=coalesce(changes->>'requirements',''),
    type_notes=coalesce(changes->>'type_notes',''), team_size=(changes->>'team_size')::int,
    latitude=(changes->>'latitude')::numeric, longitude=(changes->>'longitude')::numeric,
    minimum_age=coalesce((changes->>'minimum_age')::int,a.minimum_age)
  where id=q;
end $$;

-- Keep delivery aligned with the current minimum age policy.
create or replace function public.claim_push_work() returns table(id bigint,lease uuid,token text,ticket text,activity_id uuid,body text)
language sql security definer set search_path='' as $$
  with due as (
    select d.id from sidequest_private.push_deliveries d join public.activity_alerts a on a.id=d.alert_id
    join public.activities q on q.id=a.activity_id join public.push_devices dev on dev.token=d.token and dev.owner_id=a.recipient
    left join public.account_profiles f on f.user_id=a.recipient
    where d.state='pending' and d.next_attempt<=now() and d.attempts<12 and a.created_at>now()-interval '1 day'
      and coalesce(f.activity_alerts,true) and sidequest_private.current_age(q.host_id)>=16
      and sidequest_private.current_age(a.recipient)>=16
      and exists(select 1 from sidequest_private.age_checks c where c.user_id=a.recipient
        and sidequest_private.event_age(c.birth_date,q.starts_at)>=q.minimum_age)
      and not exists(select 1 from public.user_blocks b where (b.blocker=q.host_id and b.blocked=a.recipient) or (b.blocker=a.recipient and b.blocked=q.host_id))
    order by d.next_attempt,d.id limit 30 for update of d skip locked
  ), claimed as (
    update sidequest_private.push_deliveries d set lease=gen_random_uuid(),next_attempt=now()+interval '5 minutes',attempts=attempts+1
    from due where d.id=due.id returning d.*
  ) select c.id,c.lease,c.token,c.ticket,a.activity_id,a.body from claimed c join public.activity_alerts a on a.id=c.alert_id
$$;

notify pgrst,'reload schema';
commit;
