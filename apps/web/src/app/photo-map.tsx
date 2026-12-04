"use client";

import { useEffect, useRef, useState } from "react";
import type { ComponentProps } from "react";
import type { LiveActivities } from "@sidequest/application/activities";
import trail from "../../../../packages/ui/assets/trail.jpg";

type Props = ComponentProps<typeof LiveActivities>["ui"]["PhotoMap"] extends React.ComponentType<infer P> ? P : never;
type Point = { lat: number; lng: number };
type MapInstance = {
  fitBounds(bounds: unknown, padding: number): void;
  setCenter(center: Point): void;
  setZoom(zoom: number): void;
};
type Marker = { map: MapInstance | null; addEventListener(type: string, listener: () => void): void };
type Maps = {
  Map: new (element: HTMLElement, options: Record<string, unknown>) => MapInstance;
  LatLngBounds: new () => { extend(point: Point): void };
  marker: { AdvancedMarkerElement: new (options: Record<string, unknown>) => Marker };
};
const key = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
let pending: Promise<Maps> | undefined;

function loadMaps(apiKey: string): Promise<Maps> {
  const browser = window as Window & { google?: { maps: Maps }; gm_authFailure?: () => void };
  if (browser.google?.maps?.marker) return Promise.resolve(browser.google.maps);
  if (pending) return pending;
  pending = new Promise<Maps>((resolve, reject) => {
    const script = document.createElement("script");
    const query = new URLSearchParams({ key: apiKey, v: "weekly", libraries: "marker" });
    script.src = `https://maps.googleapis.com/maps/api/js?${query}`;
    script.async = true;
    const timer = window.setTimeout(() => reject(new Error("Map load timed out")), 12_000);
    script.onload = () => {
      clearTimeout(timer);
      if (browser.google?.maps?.marker) resolve(browser.google.maps);
      else reject(new Error("Map unavailable"));
    };
    script.onerror = () => { clearTimeout(timer); reject(new Error("Map unavailable")); };
    document.head.append(script);
  });
  return pending;
}

function photoButton(title: string, image: string, active: boolean) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "sq-photo-pin";
  button.dataset.active = String(active);
  button.setAttribute("aria-label", title);
  button.setAttribute("aria-pressed", String(active));
  const picture = document.createElement("img");
  picture.src = image;
  picture.alt = "";
  picture.onerror = () => { if (picture.src !== new URL(trail.src, location.href).href) picture.src = trail.src; };
  button.append(picture);
  return button;
}

export function PhotoMap({ pins, selected, choose, title }: Props) {
  const element = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const [activeMap, setActiveMap] = useState<{ sdk: Maps; instance: MapInstance }>();
  const latest = useRef(choose);
  useEffect(() => { latest.current = choose; }, [choose]);
  useEffect(() => {
    if (!key) return;
    let active = true;
    const browser = window as Window & { gm_authFailure?: () => void };
    const failure = () => { if (active) setReady(false); };
    browser.gm_authFailure = failure;
    void loadMaps(key).then(sdk => {
      if (!active || !element.current) return;
      const dark = document.documentElement.dataset.theme === "dark";
      const mapId = dark ? process.env.NEXT_PUBLIC_GOOGLE_MAPS_DARK_MAP_ID : process.env.NEXT_PUBLIC_GOOGLE_MAPS_LIGHT_MAP_ID;
      const instance = new sdk.Map(element.current, {
        center: { lat: 17.39, lng: 78.47 }, zoom: 11, mapId: mapId || "DEMO_MAP_ID",
        colorScheme: dark ? "DARK" : "LIGHT", gestureHandling: "cooperative",
        mapTypeControl: false, streetViewControl: false, fullscreenControl: false, clickableIcons: false,
      });
      setActiveMap({ sdk, instance });
      setReady(true);
    }).catch(failure);
    return () => { active = false; if (browser.gm_authFailure === failure) delete browser.gm_authFailure; };
  }, []);
  useEffect(() => {
    if (!activeMap || !pins.length) return;
    const { sdk, instance } = activeMap;
    const bounds = new sdk.LatLngBounds();
    const markers = pins.map(pin => {
      const position = { lat: pin.latitude, lng: pin.longitude };
      bounds.extend(position);
      const content = photoButton(pin.title, pin.image, pin.id === selected);
      content.addEventListener("click", () => latest.current(pin.id));
      return new sdk.marker.AdvancedMarkerElement({ map: instance, position, content, title: pin.title, zIndex: pin.id === selected ? 2 : 1 });
    });
    if (pins.every(pin => pin.latitude === pins[0].latitude && pin.longitude === pins[0].longitude)) {
      instance.setCenter({ lat: pins[0].latitude, lng: pins[0].longitude });
      instance.setZoom(13);
    } else instance.fitBounds(bounds, 62);
    return () => { for (const marker of markers) marker.map = null; };
  }, [activeMap, pins, selected]);
  const latitude = pins[0]?.latitude ?? 0;
  const longitude = pins[0]?.longitude ?? 0;
  const scale = Math.max(0.035, ...pins.map(pin => Math.max(Math.abs(pin.latitude - latitude), Math.abs(pin.longitude - longitude))));
  return <section className="sq-photo-map" aria-label={title}>
    <div ref={element} className="sq-google-map" aria-hidden={!ready} />
    {!ready && <div className="sq-map-fallback">
      {pins.slice(0, 16).map(pin => <button key={pin.id} type="button" className="sq-photo-pin"
        data-active={pin.id === selected} aria-pressed={pin.id === selected} aria-label={pin.title}
        onClick={() => choose(pin.id)} style={{
          left: `${50 + (pin.longitude - longitude) * 33 / scale}%`,
          top: `${49 - (pin.latitude - latitude) * 30 / scale}%`,
        }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={pin.image} alt="" onError={event => { if (!event.currentTarget.src.endsWith(trail.src)) event.currentTarget.src = trail.src; }} />
      </button>)}
      <span className="sq-map-status">{pins.length ? "Approximate areas · Map preview" : "No mapped quests in this selection"}</span>
    </div>}
  </section>;
}
