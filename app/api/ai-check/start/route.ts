import { NextResponse } from "next/server";
import { ConvexHttpClient } from "convex/browser";
import { anyApi } from "convex/server";
import { toInput } from "@/tools/website/collect/input";
import { STATE_NAMES } from "@/tools/website/collect/states";
import { canUse } from "@/tools/visibility/access";
import { words } from "@/tools/visibility/match";
import { hasLink } from "@/delivery/visibility";
import { problem } from "../problem";

export async function POST(req: Request) {
  const b = await req.json().catch(() => ({}));
  if (!canUse(b.key)) return NextResponse.json({ error: "This tool isn't open yet." }, { status: 404 });
  if (b.company) return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 400 }); // honeypot, filled only by bots
  try {
    const text = (x: unknown, max: number) => String(x ?? "").replace(/[\u0000-\u001f<>"]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
    const school = text(b.school, 90), city = text(b.city, 50), state = text(b.state, 2).toUpperCase();
    if (!school || !city) throw new Error("Please add your school's name and city.");
    if (hasLink(school) || hasLink(city)) throw new Error("Please enter the name only, without a web address.");
    if (!STATE_NAMES[state]) throw new Error("Please use a two-letter state, such as GA.");
    let site;
    try { site = toInput({ url: String(b.url ?? "").trim().slice(0, 200), schoolName: school, city, state }); } catch { site = null; }
    if (!site || !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(site.domain)) throw new Error("Please check the website address. It should look like yourschool.org.");
    const highest = ["elementary", "middle", "high"].includes(b.highest) ? b.highest : "high";
    const input = { school, city, state, highest, url: site.url, domain: site.domain };
    const token = await new ConvexHttpClient(process.env.NEXT_PUBLIC_CONVEX_URL!).mutation(anyApi.aiChecks.start, {
      secret: process.env.WORKER_SECRET!, input,
      key: [site.domain, words(school).join("-"), words(city).join("-"), state, highest].join("|"),
      ip: (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || undefined,
    });
    return NextResponse.json({ token });
  } catch (e) { return problem(e); }
}
