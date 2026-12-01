import { useState } from "react";
import type { Controls } from "./live-activities";

export function birthDateISO(value: string): string | null {
  const match = /^(\d{2})-(\d{2})-(\d{4})$/.exec(value);
  if (!match) return null;
  const [, day, month, year] = match;
  const date = new Date(Number(year), Number(month) - 1, Number(day));
  return date.getFullYear() === Number(year) && date.getMonth() === Number(month) - 1 && date.getDate() === Number(day)
    ? `${year}-${month}-${day}` : null;
}

export function birthDateDisplay(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return "";
  const [, year, month, day] = match;
  const display = `${day}-${month}-${year}`;
  return birthDateISO(display) ? display : "";
}

export function BirthDate({ ui, value, change }: { ui: Controls; value: string; change: (value: string) => void }) {
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(new Date().getMonth());
  const [year, setYear] = useState(String(new Date().getFullYear() - 16));
  const y = Number(year);
  const validYear = /^\d{4}$/.test(year) && y >= new Date().getFullYear() - 120 && y <= new Date().getFullYear();
  const days = validYear ? [...Array(new Date(y, month, 1).getDay()).fill(null), ...Array.from({ length: new Date(y, month + 1, 0).getDate() }, (_, i) => i + 1)] : [];
  function showCalendar() {
    const iso = birthDateISO(value);
    if (!open && iso) {
      setYear(iso.slice(0, 4));
      setMonth(Number(iso.slice(5, 7)) - 1);
    }
    setOpen(!open);
  }
  return <ui.Section>
    <ui.Action label={value ? `Date of birth · ${value}` : "Choose date of birth · DD-MM-YYYY"} expanded={open} press={showCalendar} />
    {open && <ui.Section>
      <ui.Field label="Date of birth (DD-MM-YYYY)" value={value} change={change} />
      <ui.Field label="Birth year (YYYY)" value={year} change={setYear} />
      <ui.Choices label="Birth month" values={Array.from({ length: 12 }, (_, i) => String(i))} labels={Array.from({ length: 12 }, (_, i) => new Date(2000, i, 1).toLocaleString("en-IN", { month: "short" }))} current={String(month)} choose={(v) => setMonth(Number(v))} />
      {!validYear && <ui.Label>Enter a valid four-digit birth year</ui.Label>}
      <ui.CalendarDays days={days} selected={birthDateISO(value) === `${year}-${String(month + 1).padStart(2, "0")}-${value.slice(0, 2)}` ? Number(value.slice(0, 2)) : 0} choose={(day) => { change(`${String(day).padStart(2, "0")}-${String(month + 1).padStart(2, "0")}-${year}`); setOpen(false); }} />
    </ui.Section>}
  </ui.Section>;
}
