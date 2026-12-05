"use client";
import { useEffect, useRef, useState, type ComponentProps, type CSSProperties } from "react";
import { connect } from "@sidequest/adapters";
import { LiveActivities } from "@sidequest/application/activities";
import { Button, Input } from "@sidequest/ui/web";
import { flushSync } from "react-dom";
import { PhotoMap } from "./photo-map";
import { immersive } from "@sidequest/ui";
import trail from "../../../../packages/ui/assets/trail.jpg";

const ui: ComponentProps<typeof LiveActivities>["ui"] = {
  areaLocation:()=>new Promise((resolve,reject)=>{
    if(!navigator.geolocation){reject(Error("Enter your approximate area manually."));return;}
    navigator.geolocation.getCurrentPosition(p=>resolve({latitude:p.coords.latitude.toFixed(2),longitude:p.coords.longitude.toFixed(2)}),
      ()=>reject(Error("Location is unavailable. You can enter your area manually.")),{enableHighAccuracy:false,maximumAge:300000,timeout:12000});
  }),
  storage: {
    getItem: async (k) => localStorage.getItem(k),
    setItem: async (k, v) => localStorage.setItem(k, v),
    removeItem: async (k) => localStorage.removeItem(k),
  },
  Exposure: function Exposure({ children, visible }) {
    const ref = useRef<HTMLDivElement>(null),
      seen = useRef(false);
    useEffect(() => {
      if (!ref.current || seen.current) return;
      const observer = new IntersectionObserver(
        (entries) => {
          if (
            !document.hidden &&
            entries.some((e) => e.isIntersecting && e.intersectionRatio >= 0.25)
          ) {
            seen.current = true;
            observer.disconnect();
            visible();
          }
        },
        { threshold: 0.25 },
      );
      observer.observe(ref.current);
      return () => observer.disconnect();
    }, [visible]);
    return (
      <div ref={ref} className="sq-activity">
        {children}
      </div>
    );
  },
  Heading: ({ children }) => <h2 className="sq-heading">{children}</h2>,
  GroupBody: ({ open, children }) => <div className="sq-profile-body" hidden={!open}>{children}</div>,
  CalendarDays: ({ days, selected, choose }) => <div className="sq-calendar" aria-label="Choose birth day">{["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map(day => <span key={day}>{day}</span>)}{days.map((day, i) => day === null ? <span key={i} /> : <button type="button" key={i} aria-pressed={day === selected} aria-label={`Day ${day}`} onClick={() => choose(day)}>{day}</button>)}</div>,
  Location: ({ children }) => <p className="sq-location"><svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5"><circle cx="4" cy="12" r="2"/><circle cx="12" cy="4" r="2"/><path d="M4 10V6a2 2 0 0 1 2-2h4"/></svg>{children}</p>,
  Cover: function Photo({ title, kicker, subtitle, image, variant, priority, sharedId, children }) {
    const [failed, setFailed] = useState<string>();
    const src = image ?? trail.src;
    const variants = image?.startsWith("https://images.unsplash.com/") ? [480, 768, 1100].map(width => {
      const url = new URL(image);
      url.searchParams.set("w", String(width));
      url.searchParams.set("q", "72");
      return `${url} ${width}w`;
    }).join(", ") : undefined;
    return (
      <header className={`sq-cover sq-photo sq-photo-${variant ?? "standard"}`}>
        <div className="sq-photo-poster" style={{ backgroundImage: `url(${trail.src})` }} />
        {/* Responsive variants come from the existing photo provider. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="sq-photo-media" src={failed === src ? trail.src : src}
          srcSet={failed === src ? undefined : variants} sizes="(max-width: 640px) 100vw, 580px" alt=""
          loading={priority ? "eager" : "lazy"} fetchPriority={priority ? "high" : "auto"} decoding="async"
          style={sharedId ? { viewTransitionName: `quest-${sharedId}` } : undefined}
          onError={() => setFailed(src)} />
        <div className="sq-photo-copy">
          <span>{kicker}</span>
          <h1>{title}</h1>
          <p>{subtitle}</p>
          {children}
        </div>
      </header>
    );
  },
  Choices: ({ label, current, values, labels, choose }) => (
    <fieldset className="sq-choices">
      <legend>{label}</legend>
      <div>
        {values.map((v, i) => (
          <button
            type="button"
            key={v}
            aria-pressed={v === current || labels?.[i]?.startsWith("✓")}
            onClick={() => choose(v)}
          >
            {labels?.[i] ?? v}
          </button>
        ))}
      </div>
    </fieldset>
  ),
  PhotoMap,
  transitionToDetail(navigate) {
    if (document.startViewTransition && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      document.startViewTransition(() => flushSync(navigate));
    } else navigate();
  },
  InterestTiles: ({ options, selected, toggle }) => <fieldset className="sq-interests">
    <legend>What sounds good lately?</legend>
    <div>{options.map(option => <button key={option.id} type="button" aria-pressed={selected.includes(option.id)}
      onClick={() => toggle(option.id)} style={{ backgroundImage: `url(${JSON.stringify(option.image)}), url(${trail.src})` }}>
      <span>{option.label}{selected.includes(option.id) && <span aria-hidden="true">✓</span>}</span>
    </button>)}</div>
  </fieldset>,
  CreateStage: ({ step, total, preview, children }) => <div className="sq-create-stage">
    <div className="sq-create-progress"><label htmlFor="quest-progress">Step {step} of {total}</label>
      <progress id="quest-progress" max={total} value={step} />
    </div>
    <aside className="sq-create-preview" aria-label="Live quest preview">{preview}</aside>
    <section className="sq-create-fields">{children}</section>
  </div>,
  DetailMap: ({ children }) => <div className="sq-detail-map">{children}</div>,
  ChatStage: ({ image, children }) => <div className="sq-chat-stage">
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img className="sq-chat-backdrop" style={{ backgroundImage: `url(${trail.src})` }} src={image ?? trail.src} alt="" onError={event => {
      if (!event.currentTarget.src.endsWith(trail.src)) event.currentTarget.src = trail.src;
    }} />
    <section className="sq-chat-sheet">{children}</section>
  </div>,
  DiscoverStage: function DiscoverStage({ map, children, snap, changeSnap }) {
    const start = useRef(0);
    return <div className="sq-discover sq-immersive" data-snap={snap}>
      <div className="sq-discover-map">{map}</div>
      <section className="sq-discover-sheet" aria-label="Discover quests">
        <button className="sq-sheet-handle" type="button" aria-label={snap < 2 ? "Expand discovery sheet" : "Collapse discovery sheet"}
          onClick={() => changeSnap(snap === 2 ? 0 : snap + 1)}
          onTouchStart={event => { start.current = event.touches[0].clientY; }}
          onTouchEnd={event => {
            const delta = event.changedTouches[0].clientY - start.current;
            if (Math.abs(delta) > 32) { event.preventDefault(); changeSnap(snap + (delta < 0 ? 1 : -1)); }
          }}><span /></button>
        {children}
      </section>
    </div>;
  },
  MapTeaser: ({ title, area, open, loading }) => <section className="sq-map-teaser">
    <h2 className="sq-heading">{title ?? (loading ? "Finding activities…" : "Explore another area")}</h2>
    <p>{area}</p>
    {open && <Button onClick={open}>View activity</Button>}
  </section>,
  FeedSummary: ({ spots, groupSize, host }) => <div className="sq-feed-summary">
    <div className="sq-avatar-stack" role="group" aria-label={`${groupSize} participants`}>
      {Array.from({ length: Math.min(3, Math.max(0, groupSize)) }, (_, index) =>
        <span key={index} aria-hidden="true">{index === 0 ? host?.slice(0, 1).toUpperCase() || "●" : "●"}</span>)}
      {groupSize > 3 && <span aria-hidden="true">+{groupSize - 3}</span>}
    </div>
    <strong key={spots}>{spots === 0 ? "Full" : `${spots} ${spots === 1 ? "spot" : "spots"} left`}</strong>
  </div>,
  FeedActions: ({ children }) => <div className="sq-feed-actions">{children}</div>,
  ActivityActions: ({ children }) => <section className="sq-activity-actions" aria-label="Your next step">{children}</section>,
  SwipePane: function SwipePane({ children, previous, next }) {
    const start = useRef({ x: 0, y: 0 });
    return <div className="sq-swipe"
      onTouchStart={event => { const touch = event.touches[0]; start.current = { x: touch.clientX, y: touch.clientY }; }}
      onTouchEnd={event => { const touch = event.changedTouches[0]; const x = touch.clientX - start.current.x;
        if (Math.abs(x) > 48 && Math.abs(x) > Math.abs(touch.clientY - start.current.y)) {
          if (x < 0) next(); else previous();
        }
      }}>{children}</div>;
  },
  Links: function Links({ item }) {
    const [code, setCode] = useState<boolean[][]>();
    const [loadingCode, setLoadingCode] = useState(false);
    const [codeError, setCodeError] = useState(false);
    const link = "/activity/" + item.id;
    return (
      <div className="sq-share">
        <a target="_blank" rel="noreferrer" href={"https://www.google.com/maps/dir/?api=1&destination=" + encodeURIComponent(item.latitude != null && item.longitude != null ? `${item.latitude},${item.longitude}` : item.area)}>Get directions to area</a>
        <a href={link}>Activity link</a>
        <a
          target="_blank"
          rel="noreferrer"
          href={
            "https://www.openstreetmap.org/search?query=" +
            encodeURIComponent(item.area)
          }
        >
          Map of area
        </a>
        <button
          disabled={loadingCode}
          onClick={() => {
            if (code) { setCode(undefined); return; }
            setLoadingCode(true);
            setCodeError(false);
            void import("@sidequest/application/share").then(({ activityCode }) => {
              setCode(activityCode(new URL(link, location.origin).href));
            }).catch(() => setCodeError(true)).finally(() => setLoadingCode(false));
          }}
        >
          {code ? "Hide QR code" : loadingCode ? "Loading QR code…" : "Show QR code"}
        </button>
        {codeError && <p role="status">The QR code could not load. Use the activity link.</p>}
        {code && (
          <svg
            aria-label="Scannable activity link"
            role="img"
            width="190"
            height="190"
            viewBox={[-4, -4, code.length + 8, code.length + 8].join(" ")}
            style={{ background: "white" }}
            shapeRendering="crispEdges"
          >
            <path
              fill="black"
              d={code
                .flatMap((row, y) =>
                  row.map((dark, x) =>
                    dark ? "M" + x + " " + y + "h1v1h-1z" : "",
                  ),
                )
                .join("")}
            />
          </svg>
        )}
      </div>
    );
  },
  Screen: ({ children, footer, contentKey, back, virtualized }) => (
    <div className="sq-shell" data-connected style={{
      "--sq-photo-background": immersive.photoBackground,
      "--sq-photo-text": immersive.photoText,
      "--sq-photo-scrim": immersive.photoScrim,
      "--sq-glass-dark": immersive.glassDark,
      "--sq-glass-light": immersive.glassLight,
      "--sq-elevation": immersive.elevation,
      "--sq-blur": `${immersive.blur}px`,
      "--sq-fast": `${immersive.fast}ms`,
      "--sq-enter": `${immersive.enter}ms`,
      "--sq-ease": immersive.ease,
    } as CSSProperties}>
      <header className="sq-mast">
        <span aria-hidden="true">↗</span>
        <strong>SideQuest</strong>
        {back && <button className="sq-back" type="button" onClick={back}>← Back</button>}
      </header>
      <div key={contentKey} className={virtualized ? "sq-content" : "sq-content motion-enter"}>{children}</div>
      {footer}
    </div>
  ),
  Theme: function Theme() {
    const [mode, setMode] = useState(
      () => localStorage.getItem("sidequest-theme") ?? "system",
    );
    return (
      <Button
        onClick={() => {
          const next =
            mode === "system" ? "light" : mode === "light" ? "dark" : "system";
          localStorage.setItem("sidequest-theme", next);
          setMode(next);
          document.documentElement.dataset.theme =
            next === "system"
              ? matchMedia("(prefers-color-scheme: dark)").matches
                ? "dark"
                : "light"
              : next;
        }}
      >
        Theme · {mode}
      </Button>
    );
  },
  Nav: ({ current, choose }) => (
    <nav aria-label="Main" className="sq-nav">
      {["Discover", "My Activities", "Create", "Alerts", "Profile"].map(
        (tab) => (
          <button
            key={tab}
            data-create={tab === "Create"}
            aria-current={tab === current ? "page" : undefined}
            onClick={() => choose(tab)}
          >
            {tab === "My Activities" ? "Quests" : tab}
          </button>
        ),
      )}
    </nav>
  ),
  Section: ({ children }) => (
    <section className="sq-section">{children}</section>
  ),
  Label: ({ children }) => <p>{children}</p>,
  Field: ({ label, value, change, secret }) => (
    <label>
      {label}
      <Input
        type={secret ? "password" : "text"}
        value={value}
        onChange={(e) => change(e.target.value)}
      />
    </label>
  ),
  Action: ({ label, press, disabled, expanded, tone }) => (
    <Button variant={tone === "quiet" ? "outline" : "primary"} onClick={press} disabled={disabled} aria-expanded={expanded}>
      {label}
    </Button>
  ),
};
export default function Connected({
  activityId,
}: { activityId?: string } = {}) {
  useEffect(() => {
    const media = matchMedia("(prefers-color-scheme: dark)");
    const sync = () => {
      const mode = localStorage.getItem("sidequest-theme");
      document.documentElement.dataset.theme =
        mode === "dark" || (mode !== "light" && media.matches)
          ? "dark"
          : "light";
    };
    sync();
    media.addEventListener("change", sync);
    window.addEventListener("storage", sync);
    return () => {
      media.removeEventListener("change", sync);
      window.removeEventListener("storage", sync);
    };
  }, []);
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const [db] = useState(() => typeof window === "undefined" ? undefined : connect(url, key));
  if (!db && url && key) return <main><ui.Label>Loading account…</ui.Label></main>;
  return (
    <main>
      <LiveActivities db={db} ui={ui} activityId={activityId} />
    </main>
  );
}
