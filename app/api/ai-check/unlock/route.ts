import { NextResponse } from "next/server";
import { ConvexHttpClient } from "convex/browser";
import { anyApi } from "convex/server";
import { problem } from "../problem";

export async function POST(req: Request) {
  const b = await req.json().catch(() => ({}));
  try {
    const clean = (x: unknown, max: number) => String(x ?? "").replace(/\s+/g, " ").trim().slice(0, max);
    const name = clean(b.name, 80), email = clean(b.email, 120).toLowerCase(), role = clean(b.role, 80);
    if (!name) throw new Error("Please add your name.");
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error("Please enter a valid email address.");
    await new ConvexHttpClient(process.env.NEXT_PUBLIC_CONVEX_URL!).mutation(anyApi.aiChecks.unlock, { secret: process.env.WORKER_SECRET!, token: String(b.token ?? ""), contact: { name, email, ...(role ? { role } : {}) } });
    return NextResponse.json({ ok: true });
  } catch (e) { return problem(e); }
}
