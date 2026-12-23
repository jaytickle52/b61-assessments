import { timingSafeEqual } from "node:crypto";

// AI_CHECK_MODE: "off" (default, nobody can start a check), "private" (only with the key in the
// link, for testing on the real site), "live" (anyone). Finished reports open in every mode.
/** The off switch also stops runs that are already queued. */
export const isOff = () => !["private", "live"].includes(process.env.AI_CHECK_MODE ?? "off");

export function canUse(key: string | null | undefined): boolean {
  const mode = process.env.AI_CHECK_MODE ?? "off";
  if (mode === "live") return true;
  const want = process.env.AI_CHECK_KEY ?? "";
  if (mode !== "private" || want.length < 12 || !key) return false;
  const a = Buffer.from(key), b = Buffer.from(want);
  return a.length === b.length && timingSafeEqual(a, b);
}
