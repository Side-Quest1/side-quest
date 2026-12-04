import { imageForCategory } from "@sidequest/shared";
import type { LiveActivity } from "@sidequest/adapters";

export type MapPin = {
  id: string;
  title: string;
  image: string;
  latitude: number;
  longitude: number;
};

export function approximatePins(items: Pick<LiveActivity, "id" | "title" | "category" | "latitude" | "longitude">[]): MapPin[] {
  return items.flatMap(item => {
    if (item.latitude == null || item.longitude == null) return [];
    const latitude = Number(item.latitude);
    const longitude = Number(item.longitude);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude) ||
        Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return [];
    return [{
      id: item.id,
      title: item.title,
      image: imageForCategory(item.category, 144),
      latitude: Math.round(latitude * 100) / 100,
      longitude: Math.round(longitude * 100) / 100,
    }];
  });
}
