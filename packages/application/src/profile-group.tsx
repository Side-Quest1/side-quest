import { useState, type ReactNode } from "react";
import type { Controls } from "./live-activities";

export function ProfileGroup({ ui, title, summary, children, initiallyOpen = false }: { ui: Controls; title: string; summary: string; children: ReactNode; initiallyOpen?: boolean }) {
  const [open, setOpen] = useState(initiallyOpen);
  return <ui.Section>
    <ui.Action label={`${title} · ${open ? "Hide" : "Open"}`} expanded={open} press={() => setOpen(!open)} />
    <ui.Label>{summary}</ui.Label>
    <ui.GroupBody open={open}><ui.Section>{children}</ui.Section></ui.GroupBody>
  </ui.Section>;
}
