import { NextResponse } from "next/server";

/** Shows our own messages (they start "Please", "You've" or "We") and hides anything technical. */
export function problem(e: unknown) {
  const raw = String((e as any)?.data ?? (e as any)?.message ?? "").replace(/^[\s\S]*Uncaught Error: /, "").split("\n")[0];
  const ours = /^(Please|You've|We've|We couldn't) /.test(raw);
  if (!ours) console.error("ai-check", e);
  return NextResponse.json({ error: ours ? raw : "Something went wrong on our end. Please try again, or email jay@banner61.com." }, { status: 400 });
}
