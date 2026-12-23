import { ConvexHttpClient } from "convex/browser";
import { anyApi } from "convex/server";
import { visibilityPage } from "@/render/visibility";

export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const report: any = await new ConvexHttpClient(process.env.NEXT_PUBLIC_CONVEX_URL!).query(anyApi.aiChecks.report, { secret: process.env.WORKER_SECRET!, token });
  if (!report) return new Response("This report isn't ready yet, or the link is wrong. Email jay@banner61.com if you need help.", { status: 404 });
  return new Response(visibilityPage(report, process.env.CTA_URL), { headers: { "Content-Type": "text/html; charset=utf-8", "X-Robots-Tag": "noindex, nofollow", "Referrer-Policy": "no-referrer" } });
}
