// Run on a fresh, disposable postgres:16 container with no published ports.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readdir, readFile } from "node:fs/promises";

const container = process.env.SIDEQUEST_RELEASE_PG;
assert.match(container ?? "", /^sidequest-release-pg-[0-9a-f]{8}$/);
function sql(input, actor) {
  return new Promise((resolve, reject) => {
    const child = spawn("docker", ["exec", "-i", container, "psql", "-XqAt", "-v", "ON_ERROR_STOP=1", "-U", "postgres"]);
    let output = "", errors = "";
    child.stdout.on("data", chunk => { output += chunk; });
    child.stderr.on("data", chunk => { errors += chunk; });
    child.on("error", reject);
    child.stdin.on("error", reject);
    child.on("close", code => code === 0 ? resolve(output.trim()) : reject(Error(errors)));
    child.stdin.end("set statement_timeout='12s';\n" + (actor ? `set role authenticated; set request.jwt.claim.sub='${actor}';\n` : "") + input + "\n");
  });
}

await sql(`create role anon; create role authenticated; create schema auth;
  create table auth.users(id uuid primary key);
  create function auth.uid() returns uuid language sql stable as
    $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
  grant usage on schema auth to authenticated;`);
const migrations = new URL("../migrations/", import.meta.url);
for (const file of (await readdir(migrations)).filter(file => file.endsWith(".sql")).sort()) {
  await sql(await readFile(new URL(file, migrations), "utf8"));
}

const [host, guest, stranger, minor] = [1, 2, 3, 4].map(n => `00000000-0000-4000-8000-00000000000${n}`);
await sql(`insert into auth.users values ('${host}'), ('${guest}'), ('${stranger}'), ('${minor}');`);
const birthDate = years => `((now() at time zone 'Asia/Kolkata')::date - interval '${years} years')::date`;
const saveDOB = (actor, years) => sql(`select public.save_birth_date(${birthDate(years)});`, actor);
await assert.rejects(saveDOB(minor, 15), /at least 16/);
assert.equal(await sql("select public.my_birth_date();", minor), "");
await Promise.all([saveDOB(host, 35), saveDOB(guest, 25), saveDOB(stranger, 25)]);
assert.equal(await sql("select public.my_birth_date();", guest), await sql(`select ${birthDate(25)};`));
await assert.rejects(sql("select birth_date from sidequest_private.age_checks;", stranger), /permission denied/);

const create = (mode, age = 18) => sql(`insert into public.activities(title,description,area,starts_at,ends_at,capacity,join_mode,minimum_age)
  values('Release walk','Local test','Hyderabad',now()+interval '30 minutes',now()+interval '2 hours',2,'${mode}',${age}) returning id;`, host);
const action = (actor, quest, operation, target = null) =>
  sql(`select public.change_participation('${quest}','${operation}',${target ? `'${target}'` : "null"});`, actor);
const statuses = (quest, actor) => sql(`select status from public.participations where activity_id='${quest}' and user_id='${actor}';`);
const exactlyOne = async (a, b, error) => {
  const outcomes = await Promise.allSettled([a, b]);
  assert.equal(outcomes.filter(outcome => outcome.status === "fulfilled").length, 1, JSON.stringify(outcomes));
  assert.match(outcomes.find(outcome => outcome.status === "rejected").reason.message, error);
};

await assert.rejects(create("instant", 15), /check constraint/);
await assert.rejects(create("instant", 101), /check constraint/);
await assert.rejects(create("instant", 100), /requires age 100/);

const instant = await create("instant");
await exactlyOne(action(guest, instant, "join"), action(stranger, instant, "join"), /full/i);
const winner = await statuses(instant, guest) === "accepted" ? guest : stranger;
const outsider = winner === guest ? stranger : guest;
assert.equal(await sql(`select count(*) from public.participations where activity_id='${instant}' and status='accepted';`), "2");
await assert.rejects(sql(`insert into public.activity_messages(activity_id,body) values ('${instant}','Hello');`, outsider), /row-level security/);
await sql(`insert into public.activity_messages(activity_id,body) values ('${instant}','Hello');`, winner);
assert.equal(await sql("select body from public.activity_messages;", host), "Hello");
await sql(`insert into public.safety_reports(activity_id,reported_user,reason) values ('${instant}','${host}','Local test report');`, winner);
assert.equal(await sql("select count(*) from public.safety_reports;", winner), "1");
assert.equal(await sql("select count(*) from public.safety_reports;", host), "0");
assert.equal(await sql("select count(*) from public.safety_reports;", outsider), "0");
console.log("PASS authenticated host, participant, stranger: age bounds, owner DOB, report isolation, last seat and chat RLS");

const approval = await create("approval");
await Promise.all([action(guest, approval, "join"), action(stranger, approval, "join")]);
await assert.rejects(action(guest, approval, "approve", stranger), /Host required/);
await exactlyOne(action(host, approval, "approve", guest), action(host, approval, "approve", stranger), /full/i);
assert.equal(await sql(`select count(*) from public.participations where activity_id='${approval}' and status='accepted';`), "2");

const dobRace = await create("instant", 24);
const racer = winner === guest ? guest : stranger;
await exactlyOne(action(racer, dobRace, "join"), saveDOB(racer, 20), /active quests|requires age 24|unavailable/i);
assert.equal(await statuses(dobRace, racer) === "accepted", Number(await sql("select public.my_age_status();", racer)) >= 24);
await saveDOB(racer, 25);

const cancel = await create("approval");
const cancelled = await Promise.allSettled([action(guest, cancel, "join"), action(host, cancel, "cancel")]);
assert.equal(cancelled[1].status, "fulfilled");
if (cancelled[0].status === "rejected") assert.match(cancelled[0].reason.message, /unavailable/i);
assert.equal(await sql(`select state from public.activities where id='${cancel}';`), "cancelled");
assert.notEqual(await statuses(cancel, guest), "pending");
console.log("PASS parallel approvals, join vs DOB edit, and cancellation vs join");

await sql(`insert into public.user_blocks(blocked) values ('${host}');`, winner);
assert.equal(await sql(`select count(*) from public.activities where id='${instant}';`, winner), "0");
assert.equal(await sql("select count(*) from public.activity_messages;", host), "0");

await sql("select sidequest_private.tick(); select sidequest_private.tick();");
assert.equal(await sql(`select count(*) from public.activity_alerts where activity_id='${approval}' and recipient='${host}'
  and body='Your activity starts within the hour.';`), "1");
await sql(`update public.activities set starts_at=now()-interval '2 hours',ends_at=now()-interval '1 hour' where id='${approval}';
  select sidequest_private.tick();`);
assert.equal(await sql(`select state from public.activities where id='${approval}';`), "expired");
assert.equal(await sql(`select count(*) from public.participations where activity_id='${approval}' and status='pending';`), "0");
console.log("PASS block isolation, reminder idempotency and expiration on disposable PostgreSQL");
