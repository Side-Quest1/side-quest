import { approximatePins } from "./map-pins";
import { useEffect, useMemo, useState } from "react";
import {
  imageForCategory,
  QUEST_CATEGORIES,
  QUEST_ACTIVITY_TYPES,
} from "@sidequest/shared";
import {
  RecommendationService,
  type DiscoveryFilters,
  type DiscoveryCursor,
  type RecommendedActivity,
  type SupabaseClient,
} from "@sidequest/adapters";
import type { Controls } from "./live-activities";

export function useDiscovery(
  db: SupabaseClient,
  active: boolean,
  revision: number,
  storage: Controls["storage"],
  user: string,
) {
  const service = useMemo(() => new RecommendationService(db), [db]);
  const [filters, setFilters] = useState<DiscoveryFilters>({});
  const [map, setMap] = useState(true);
  const [advanced, setAdvanced] = useState(false);
  const [depth, setDepth] = useState(1);
  const [rows, setRows] = useState<RecommendedActivity[]>([]);
  const [next, setNext] = useState<DiscoveryCursor | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [restored, setRestored] = useState(false);
  const storageKey = "sidequest.discovery." + user;
  useEffect(() => {
    let current = true;
    void storage
      .getItem(storageKey)
      .then((raw) => {
        if (!current || !raw) return;
        const state = JSON.parse(raw);
        if (state.filters && typeof state.filters === "object")
          setFilters(
            Object.fromEntries(
              Object.entries(state.filters).filter(
                ([k, v]) =>
                  [
                    "category",
                    "mode",
                    "type",
                    "budget",
                    "spots",
                    "distance",
                    "from",
                    "until",
                    "search",
                  ].includes(k) && typeof v === "string",
              ),
            ),
          );
        setMap(state.map !== false);
        if (Number.isInteger(state.depth))
          setDepth(Math.min(20, Math.max(1, state.depth)));
      })
      .catch(() => {})
      .finally(() => {
        if (current) setRestored(true);
      });
    return () => {
      current = false;
    };
  }, [storage, storageKey]);
  useEffect(() => {
    if (restored)
      void storage
        .setItem(storageKey, JSON.stringify({ filters, depth, map }))
        .catch(() => {});
  }, [restored, storageKey, storage, filters, depth, map]);
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const [cache] = useState(() => ({
    key: "",
    pages: [] as Awaited<ReturnType<typeof service.page>>[],
  }));
  useEffect(() => {
    if (!active || !restored) return;
    const controller = new AbortController();
    const key = JSON.stringify([filters, timezone, refresh, revision]);
    if (cache.key !== key) {
      cache.pages = [];
      cache.key = key;
      setRows([]);
      setNext(null);
    }
    setLoading(true);
    setError("");
    const timer = setTimeout(async () => {
      try {
        while (cache.pages.length < depth) {
          const previous = cache.pages.at(-1);
          if (previous && !previous.next) break;
          const page = await service.page(
            { ...filters, timezone },
            previous?.next,
            controller.signal,
          );
          if (controller.signal.aborted) return;
          cache.pages.push(page);
        }
        setRows(cache.pages.flatMap((p) => p.items));
        setNext(cache.pages.at(-1)?.next ?? null);
      } catch (e) {
        if (!controller.signal.aborted)
          setError(
            e && typeof e === "object" && "message" in e
              ? String(e.message)
              : "Unable to load activities.",
          );
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 180);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [
    active,
    cache,
    depth,
    filters,
    refresh,
    revision,
    service,
    timezone,
    restored,
  ]);
  function filter(key: keyof DiscoveryFilters, value: string) {
    setDepth(1);
    setFilters((current) => {
      const result = { ...current };
      if (value) result[key] = value;
      else delete result[key];
      return result;
    });
  }
  return {
    filters,
    filter,
    map,
    setMap,
    advanced,
    setAdvanced,
    rows,
    next,
    loading,
    error,
    service,
    more: () => setDepth((n) => n + 1),
    reload: () => setRefresh((n) => n + 1),
    reset: () => {
      setFilters({});
      setDepth(1);
    },
  };
}

export function Discovery({
  feed,
  ui,
  open,
  run,
  join,
  busy,
}: {
  feed: ReturnType<typeof useDiscovery>;
  ui: Controls;
  open: (id: string) => void;
  join: (id: string) => void;
  busy: boolean;
  run: (work: () => Promise<void>) => void;
}) {
  const { Cover, Heading, Section, Field, Action, Choices, Label } = ui;
  const { filters, filter } = feed;
  const [collection,setCollection]=useState("For you");
  const options:Record<string,RecommendedActivity[]>={
    "For you":feed.rows,
    "Happening soon":feed.rows.filter(a=>Date.parse(a.starts_at)<Date.now()+86400000),
    "Weekend plans":feed.rows.filter(a=>[0,6].includes(new Date(a.starts_at).getDay())),
    "Based on your interests":feed.rows.filter(a=>a.reason.startsWith("Matches your")),
    "Near you":feed.rows.filter(a=>a.reason==="Within your preferred distance."),
    "Easy to join":feed.rows.filter(a=>a.join_mode==="instant"),
  };
  const current=options[collection]?.length?collection:"For you";
  const rows=options[current];
  const [pin, setPin] = useState("");
  const [nearby, setNearby] = useState(false);
  const [photo, setPhoto] = useState("");
  const snap = feed.map ? (nearby ? 1 : 0) : 2;
  const changeSnap = (index: number) => {
    const next = Math.max(0, Math.min(2, index));
    feed.setMap(next !== 2);
    setNearby(next === 1);
  };
  const [range, setRange] = useState({ from: "", until: "" }),
    [rangeError, setRangeError] = useState("");
  const mapped = useMemo(() => approximatePins(rows), [rows]);
  const selected = mapped.find(a => a.id === pin) ?? mapped[0];
  const active = rows.find(a => a.id === (snap === 2 ? photo : selected?.id)) ?? rows[0];
  const activeIndex = active ? rows.indexOf(active) : 0;
  const stepPhoto = (delta: number) => {
    const next = rows[activeIndex + delta];
    if (next) setPhoto(next.id);
  };
  function card(a: RecommendedActivity) {
    return (
      <ui.Exposure
        key={a.id}
        visible={() =>
          void feed.service.record(a.id, "impression").catch(() => {})
        }
      >
        <Section>
          <Cover
            title={a.title}
            variant="feed"
            priority
            sharedId={a.id}
            kicker={a.category}
            subtitle={a.area + " · " + (a.cost_inr === 0 ? "Free" : "₹" + a.cost_inr)}
            image={imageForCategory(a.category)}
          >
            <ui.FeedSummary spots={a.available_spots} groupSize={a.capacity - a.available_spots} host={a.activity_host} />
          </Cover>
          <ui.Location>{a.area}</ui.Location>
          <Label>
            {new Date(a.starts_at).toLocaleString()} ·{" "}
            {a.available_spots} spots ·{" "}
            {a.cost_inr === 0 ? "Free" : "₹" + a.cost_inr} · {a.minimum_age ?? 16}+
          </Label>
          <Label>{a.reason}</Label>
          <ui.FeedActions>
            <Action label={a.join_mode === "approval" ? "Request to join" : "Join"}
              disabled={busy || a.available_spots <= 0 || Date.parse(a.starts_at) <= Date.now()}
              press={() => join(a.id)} />
            <Action label="View activity" tone="quiet" press={() => {
              open(a.id);
              void feed.service.record(a.id, "detail").catch(() => {});
            }} />
          </ui.FeedActions>
          <Choices
            label="Discovery actions"
            current=""
            values={["Save", "Dismiss"]}
            choose={(v) =>
              run(async () => {
                await feed.service.record(
                  a.id,
                  v === "Save" ? "save" : "dismiss",
                );
              })
            }
          />
        </Section>
      </ui.Exposure>
    );
  }
  const header = (
    <Section>
      {feed.rows.length>0 && <Choices label="Explore this selection" current={current} values={Object.keys(options).filter(k=>options[k].length>0)} choose={setCollection}/>}
      <Field
        label="Search activities or areas"
        value={filters.search ?? ""}
        change={(s) => filter("search", s)}
      />
      <Choices
        label="Category"
        current={filters.category ?? "All"}
        values={["All", ...QUEST_CATEGORIES.map((c) => c.id)]}
        choose={(s) => filter("category", s === "All" ? "" : s)}
      />
      <Action
        label={feed.advanced ? "Hide filters" : "More filters"}
        tone="quiet"
        press={() => feed.setAdvanced(!feed.advanced)}
      />
      {feed.advanced && (
        <Section>
          {(
            [
              ["budget", "Maximum budget (INR)"],
              ["distance", "Distance from preferred coordinates (km)"],
              ["spots", "Minimum open spots"],
            ] as const
          ).map(([k, label]) => (
            <Field
              key={k}
              label={label}
              value={filters[k] ?? ""}
              change={(s) => {
                if (/^\d{0,7}$/.test(s)) filter(k, s);
              }}
            />
          ))}
          <Choices
            label="Join mode"
            current={filters.mode ?? "Any mode"}
            values={["Any mode", "instant", "approval"]}
            choose={(s) => filter("mode", s === "Any mode" ? "" : s)}
          />
          <Choices
            label="Activity type"
            current={filters.type ?? "All types"}
            values={["All types", ...QUEST_ACTIVITY_TYPES.map((t) => t.id)]}
            choose={(s) => filter("type", s === "All types" ? "" : s)}
          />
          <Choices
            label="Schedule"
            current={filters.until ? "Next 7 days" : "Any date"}
            values={["Any date", "Next 7 days"]}
            choose={(s) => {
              const end = new Date();
              end.setDate(end.getDate() + 7);
              filter("until", s === "Any date" ? "" : end.toISOString());
            }}
          />
          <Field
            label="Starting after (local YYYY-MM-DDTHH:MM)"
            value={range.from}
            change={(from) => setRange({ ...range, from })}
          />
          <Field
            label="Starting before (local YYYY-MM-DDTHH:MM)"
            value={range.until}
            change={(until) => setRange({ ...range, until })}
          />
          <Action
            label="Apply time range"
            press={() => {
              if (
                Object.values(range).some(
                  (v) =>
                    v &&
                    (!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(v) ||
                      !Number.isFinite(Date.parse(v))),
                ) ||
                (range.from && range.until && range.from >= range.until)
              ) {
                setRangeError("Enter a valid local time range.");
                return;
              }
              setRangeError("");
              for (const k of ["from", "until"] as const)
                filter(k, range[k] ? new Date(range[k]).toISOString() : "");
            }}
          />
          {!!rangeError && <Label>{rangeError}</Label>}
          <Action label="Reset filters" press={feed.reset} />
        </Section>
      )}
      <Action label="Refresh activities" tone="quiet" press={feed.reload} />
      {feed.error ? (
        <Label>{feed.error}</Label>
      ) : feed.loading ? (
        <Label>Finding activities…</Label>
      ) : rows.length === 0 ? (
        <Section>
          <Heading>Your next plan is waiting.</Heading>
          <Label>Try widening your filters, or refresh for newly posted activities nearby.</Label>
          <Action label="Reset discovery filters" press={feed.reset} />
        </Section>
      ) : null}
    </Section>
  );
  return <ui.DiscoverStage snap={snap} changeSnap={changeSnap} map={
    <ui.PhotoMap pins={mapped} selected={selected?.id} choose={id => { setPin(id); setPhoto(id); }} title="Approximate quest areas" />
  }>
    <Section>
      <Heading>Explore nearby</Heading>
      <Choices
        label="Discovery view"
        current={["Map", "Nearby", "Feed"][snap]}
        values={["Map", "Nearby", "Feed"]}
        choose={(value) => changeSnap(["Map", "Nearby", "Feed"].indexOf(value))}
      />
    </Section>
    {active && (snap === 0 ? <Section>
      <Heading>{active.title}</Heading>
      <ui.Location>{active.area}</ui.Location>
      <Action label="View activity" press={() => {
        open(active.id);
        void feed.service.record(active.id, "detail").catch(() => {});
      }} />
    </Section> : <ui.SwipePane previous={() => stepPhoto(-1)} next={() => stepPhoto(1)}>
      {card(active)}
      {snap === 2 && <Section>
        <Label>{activeIndex + 1} of {rows.length}</Label>
        <Action label="Previous photo" tone="quiet" disabled={activeIndex === 0} press={() => stepPhoto(-1)} />
        <Action label="Next photo" tone="quiet" disabled={activeIndex >= rows.length - 1} press={() => stepPhoto(1)} />
      </Section>}
    </ui.SwipePane>)}
    {snap !== 2 && mapped.length > 1 && <Choices label="Map locations"
      current={selected?.id ?? ""} values={mapped.map(item => item.id)} labels={mapped.map(item => item.title)} choose={setPin} />}
    {header}
    {feed.next && <Action label="Load more activities" tone="quiet" disabled={feed.loading} press={feed.more} />}
  </ui.DiscoverStage>;
}
