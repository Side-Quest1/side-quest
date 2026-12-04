import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

test('self-declared DOB and event minimum age are enforced without moderator access', async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated; create schema auth;
      create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      grant usage on schema auth to authenticated;`);
    const folder = new URL('../migrations/', import.meta.url);
    for (const file of (await readdir(folder)).filter(f => f.endsWith('.sql')).sort()) await db.exec(await readFile(new URL(file, folder), 'utf8'));
    const ids = [1,2,3,4].map(n => `00000000-0000-4000-8000-00000000000${n}`);
    for (const id of ids) await db.query('insert into auth.users values($1)', [id]);
    const login = id => db.query("select set_config('request.jwt.claim.sub',$1,false)", [id]);
    await db.exec('set role authenticated');
    await login(ids[0]);
    await assert.rejects(() => db.exec("select public.save_birth_date(null)"), /at least 16/);
    await assert.rejects(() => db.exec("select public.save_birth_date(((now() at time zone 'Asia/Kolkata')::date - interval '16 years' + interval '1 day')::date)"), /at least 16/);
    await db.exec("select public.save_birth_date(((now() at time zone 'Asia/Kolkata')::date - interval '25 years')::date)");
    const ownDOB = (await db.query('select public.my_birth_date()::text as dob')).rows[0].dob;
    assert.match(ownDOB, /^\d{4}-\d{2}-\d{2}$/);
    await assert.rejects(() => db.exec('select * from sidequest_private.age_checks'), /permission denied/);
    await assert.rejects(() => db.exec('select * from public.pending_age_verifications()'), /permission denied/);
    const q = (await db.query(`insert into public.activities(title,description,area,starts_at,ends_at,capacity,join_mode,minimum_age)
      values('Cricket','Evening game','Hyderabad',now()+interval '1 day',now()+interval '2 days',6,'instant',21) returning id`)).rows[0].id;
    await login(ids[1]);
    assert.equal((await db.query('select public.my_birth_date() as dob')).rows[0].dob, null);
    await db.exec("select public.save_birth_date(((now() at time zone 'Asia/Kolkata')::date - interval '21 years' + interval '7 days')::date)");
    assert.equal((await db.query('select id from public.activities where id=$1',[q])).rows.length, 0);
    await assert.rejects(() => db.query("select public.change_participation($1,'join')",[q]), /21|unavailable/i);
    await login(ids[2]);
    await db.exec("select public.save_birth_date(((now() at time zone 'Asia/Kolkata')::date - interval '21 years')::date)");
    await db.query("select public.change_participation($1,'join')",[q]);
    await db.query("insert into public.activity_messages(activity_id,body) values($1,'Ready for the game')",[q]);
    await assert.rejects(() => db.exec("select public.save_birth_date(((now() at time zone 'Asia/Kolkata')::date - interval '20 years')::date)"), /active quests/);
    // Exactly 21 on the event date, while still 20 today.
    await login(ids[1]);
    await db.exec("select public.save_birth_date((((now() + interval '1 day') at time zone 'Asia/Kolkata')::date - interval '21 years')::date)");
    assert.equal((await db.query('select public.my_age_status() as age')).rows[0].age, 20);
    await db.query("select public.change_participation($1,'join')",[q]);
    await db.exec('reset role');
    await assert.rejects(() => db.query("update public.activities set starts_at=starts_at-interval '1 day' where id=$1",[q]), /existing participant/);
    await assert.rejects(() => db.query('update public.activities set minimum_age=22 where id=$1',[q]), /existing participant/);
    await assert.rejects(() => db.query('update public.activities set minimum_age=15 where id=$1',[q]), /check constraint/);
    await db.exec("set role authenticated; set time zone 'Etc/GMT+12'");
    await login(ids[3]);
    await db.exec("select public.save_birth_date(((now() at time zone 'Asia/Kolkata')::date - interval '16 years')::date)");
    assert.equal((await db.query('select public.my_age_status() as age')).rows[0].age, 16);
    await db.exec("insert into public.push_devices(token) values ('ExpoPushToken[release-test-teen]')");
    const teenQuest = (await db.query(`insert into public.activities(title,description,area,starts_at,ends_at,capacity,join_mode)
      values('Walk','Local walk','Hyderabad',now()+interval '1 day',now()+interval '2 days',6,'approval') returning id`)).rows[0].id;
    await assert.rejects(() => db.query(`insert into public.activities(title,description,area,starts_at,ends_at,capacity,join_mode,minimum_age)
      values('Over age','Local walk','Hyderabad',now()+interval '1 day',now()+interval '2 days',6,'instant',18)`), /18|unavailable/i);
    await login(ids[0]);
    await db.query("select public.change_participation($1,'join')",[teenQuest]);
    await login(ids[3]);
    await db.query("select public.change_participation($1,'approve',$2)",[teenQuest,ids[0]]);
    assert.equal((await db.query("select status from public.participations where activity_id=$1 and user_id=$2",[teenQuest,ids[0]])).rows[0].status, 'accepted');
    await login(ids[0]);
    const adultQuest = (await db.query(`insert into public.activities(title,description,area,starts_at,ends_at,capacity,join_mode)
      values('Open walk','Local walk','Hyderabad',now()+interval '1 day',now()+interval '2 days',6,'instant') returning id`)).rows[0].id;
    await db.exec('reset role');
    for (const id of [q, adultQuest]) {
      await db.query("insert into public.activity_alerts(activity_id,recipient,body) values($1,$2,'Release push check')", [id,ids[3]]);
    }
    const claimed = (await db.query("select activity_id from public.claim_push_work()")).rows.map(job => job.activity_id);
    assert.ok(claimed.includes(adultQuest), 'An eligible teen can receive alerts for an adult-hosted quest');
    assert.ok(!claimed.includes(q), 'An under-threshold recipient cannot receive quest push work');
  } finally { await db.close(); }
});
