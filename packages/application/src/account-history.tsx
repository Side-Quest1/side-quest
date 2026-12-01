import { useEffect, useState } from "react";
import type { SupabaseClient } from "@sidequest/adapters";
import { BirthDate, birthDateDisplay, birthDateISO } from "./birth-date";
import type { Controls } from "./live-activities";

export function AccountHistory({
  ui,
  db,
  user,
  open,
}: {
  ui: Controls;
  db: SupabaseClient;
  user: string;
  open: (id: string) => void;
}) {
  const { Section, Label, Heading, Action } = ui;
  const [blocks, setBlocks] = useState<string[]>([]),
    [reports, setReports] = useState<
      { id: string; state: string; reason: string }[]
    >([]);
  const [saved, setSaved] = useState<{ id: string; title: string }[]>([]);
  const [age, setAge] = useState<number | null>(),
    [birthDate, setBirthDate] = useState(""),
    [notice, setNotice] = useState(""),
    [rev, refresh] = useState(0);
  useEffect(() => {
    let active = true;
    void Promise.all([
      db.from("user_blocks").select("blocked").eq("blocker", user).limit(100),
      db
        .from("safety_reports")
        .select("id,state,reason")
        .eq("reporter", user)
        .order("created_at", { ascending: false })
        .limit(30),
      db
        .from("discovery_interactions")
        .select("activity:activities(id,title)")
        .eq("user_id", user)
        .eq("kind", "save")
        .order("happened_at", { ascending: false })
        .limit(60),
      db.rpc("my_age_status"),
      db.rpc("my_birth_date"),
    ]).then(([b, r, s, a, dob]) => {
      if (!active) return;
      const error = b.error ?? r.error ?? s.error ?? a.error ?? dob.error;
      if (error) {
        setNotice(error.message);
        return;
      }
      setBlocks((b.data ?? []).map((row) => row.blocked));
      setReports(r.data ?? []);
      setSaved((s.data ?? []).flatMap((row) => row.activity ?? []));
      setAge(a.data);
      setBirthDate(birthDateDisplay(dob.data ?? ""));
    });
    return () => {
      active = false;
    };
  }, [db, user, rev]);
  return (
    <Section>
      <Heading>Age eligibility</Heading>
      <Label>Your date of birth stays private. SideQuest requires 16+, and hosts can set a higher minimum age.</Label>
      {!!age && <Label>Date of birth saved · quest eligibility is checked automatically</Label>}
      <BirthDate ui={ui} value={birthDate} change={setBirthDate} />
      <Action label="Save date of birth" press={async () => {
        const iso = birthDateISO(birthDate);
        if (!iso) { setNotice("Enter a valid date as DD-MM-YYYY"); return; }
        const { error } = await db.rpc("save_birth_date", { birth_date: iso });
        if (error) setNotice(error.message);
        else { setNotice("Date of birth saved. No moderator approval is needed."); refresh(n => n + 1); }
      }} />
      {saved.length > 0 && (
        <Section>
          <Heading>Saved activities</Heading>
          {saved.map((a) => (
            <Action key={a.id} label={a.title} press={() => open(a.id)} />
          ))}
        </Section>
      )}
      {blocks.length > 0 && (
        <Section>
          <Heading>Blocked users</Heading>
          {blocks.map((id) => (
            <Action
              key={id}
              label={"Unblock " + id}
              press={async () => {
                const { error } = await db
                  .from("user_blocks")
                  .delete()
                  .eq("blocked", id);
                if (error) setNotice(error.message);
                else refresh((n) => n + 1);
              }}
            />
          ))}
        </Section>
      )}
      {reports.length > 0 && (
        <Section>
          <Heading>My reports</Heading>
          {reports.map((r) => (
            <Label key={r.id}>
              {r.state} · {r.reason}
            </Label>
          ))}
        </Section>
      )}
      {!!notice && <Label>{notice}</Label>}
    </Section>
  );
}
