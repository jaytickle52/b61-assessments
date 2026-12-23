import { notFound } from "next/navigation";
import { canUse } from "@/tools/visibility/access";
import Check from "./Check";
import "./check.css";

export const dynamic = "force-dynamic"; // reads AI_CHECK_MODE on every visit

export async function generateMetadata() {
  return {
    title: "Free AI Visibility Report for Christian Schools | Banner 61",
    description: "See whether ChatGPT, Gemini and Perplexity name your school when parents ask, which schools they name instead, and what to do next.",
    ...(process.env.AI_CHECK_MODE === "live" ? {} : { robots: { index: false, follow: false } }),
  };
}

export default async function Page({ searchParams }: { searchParams: Promise<{ key?: string }> }) {
  const { key } = await searchParams;
  if (!canUse(key)) notFound();
  return <Check accessKey={key} />;
}
