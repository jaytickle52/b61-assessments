import { NextResponse } from "next/server";
import { ConvexHttpClient } from "convex/browser";
import { anyApi } from "convex/server";

export async function GET(req: Request) {
  const token = new URL(req.url).searchParams.get("token") ?? "";
  const s = await new ConvexHttpClient(process.env.NEXT_PUBLIC_CONVEX_URL!).query(anyApi.aiChecks.status, { secret: process.env.WORKER_SECRET!, token });
  return NextResponse.json(s ?? { status: "missing" }, { headers: { "Cache-Control": "no-store" } });
}
