"use client";
import Connected from "../../connected";
export function ActivityClient({ id }: { id: string }) {
  return <Connected activityId={id} />;
}
