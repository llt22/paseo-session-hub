export type CompactTime =
  | { readonly unit: "now" }
  | { readonly unit: "minutes" | "hours" | "days"; readonly value: number }
  | { readonly unit: "date"; readonly month: number; readonly day: number };

/** now / 5m / 3h / 2d / Jan 15 的结构化结果，文案由 i18n 决定。 */
export function compactTime(ts: number, nowTs: number): CompactTime | null {
  if (!ts || !Number.isFinite(ts)) return null;
  const minutes = Math.max(0, Math.floor((nowTs - ts) / 60_000));
  if (minutes < 1) return { unit: "now" };
  if (minutes < 60) return { unit: "minutes", value: minutes };
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return { unit: "hours", value: hours };
  const days = Math.floor(hours / 24);
  if (days < 7) return { unit: "days", value: days };
  const date = new Date(ts);
  return { unit: "date", month: date.getMonth(), day: date.getDate() };
}
