import { after, NextResponse } from "next/server";
import { ConvexHttpClient } from "convex/browser";
import { anyApi } from "convex/server";
import { isOff } from "@/tools/visibility/access";
import { ask, pool } from "@/tools/visibility/ask";
import { buildVisibility } from "@/tools/visibility/build";
import { matchSchool, schoolsIn } from "@/tools/visibility/match";
import { questions } from "@/tools/visibility/questions";
import { sendWithLogin } from "@/tools/visibility/send";
import { TOOLS, type Answer, type SchoolInput } from "@/tools/visibility/types";
import { emailVisibility, noteResult, saveLead } from "@/delivery/visibility";

// The worker. Convex calls it twice per school: once for the opening question, and again for the
// rest after an email is left. Each answer is saved as it arrives, so a second try only asks
// what is missing.

export const runtime = "nodejs";
export const maxDuration = 300;

const AT_ONCE = 8;
const STOP_ASKING = 260_000; // no question runs past this, so the report is built before the 300-second limit
const ENOUGH = 25; // scored answers, out of 30

export async function POST(req: Request) {
  const secret = process.env.WORKER_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { id } = await req.json();
  after(() => run(id, secret));
  return NextResponse.json({ ok: true }, { status: 202 });
}

async function run(id: string, secret: string) {
  const cx = new ConvexHttpClient(process.env.NEXT_PUBLIC_CONVEX_URL!);
  const api = anyApi.aiChecks;
  const send = sendWithLogin(Date.now() + STOP_ASKING);
  let attempts = 0;
  try {
    const found: any = await cx.query(api.get, { secret, id });
    if (!found) return;
    attempts = found.check.attempts;
    if (isOff()) throw new Error("The tool is switched off");
    const { check } = found, s: SchoolInput = check.input, qs = questions(s);
    const answers: Answer[] = found.answers;
    const askAndSave = async (job: { q: (typeof qs)[number]; tool: Answer["tool"] }) => {
      const a = await ask(send, job.q, job.tool);
      if (!a.ok) return console.error("ai-check answer", id, job.q.id, job.tool, a.error);
      answers.push(a);
      await cx.mutation(api.addAnswer, { secret, id, answer: JSON.parse(JSON.stringify(a)) });
    };

    if (check.status === "asking") {
      if (!answers.length) await askAndSave({ q: qs[0], tool: "chatgpt" });
      if (!answers.length) throw new Error("The opening question got no answer");
      const m = matchSchool(answers[0], s);
      const others = schoolsIn(answers[0], s.city).filter((n) => matchSchool({ ...answers[0], text: `**${n}**`, places: [], links: [] }, s).named === "no");
      await cx.mutation(api.firstDone, { secret, id, first: { named: m.named, question: qs[0].text, others: others.slice(0, 5) } });
      return;
    }
    if (check.status !== "running" || !check.contact) return;

    let contactId: string | undefined = check.ghlContactId;
    if (!contactId) {
      contactId = await saveLead(check.contact, s).catch((e) => { console.error("ai-check GHL", id, e); return undefined; });
      if (contactId) await cx.mutation(api.delivered, { secret, id, ghlContactId: contactId });
    }
    let report = check.report;
    if (!report) {
      const todo = qs.flatMap((q) => TOOLS.map((t) => ({ q, tool: t.id }))).filter((j) => !answers.some((a) => a.q === j.q.id && a.tool === j.tool));
      await pool(todo, AT_ONCE, askAndSave);
      const built = buildVisibility(s, qs, answers, new Date().toISOString().slice(0, 10));
      if (built.total < ENOUGH) throw new Error(`Only ${built.total} of 30 answers came back`);
      report = JSON.parse(JSON.stringify(built));
    }
    await cx.mutation(api.finish, { secret, id, report });

    // The report is already on screen, so a failure here is logged rather than shown.
    if (check.deliveredAt) return;
    const link = `${process.env.APP_URL}/ai-visibility-report/${check.token}`;
    const [mail, note] = await Promise.allSettled([emailVisibility(check.contact, report, link), contactId ? noteResult(contactId, check.contact, report, link) : undefined]);
    for (const x of [mail, note]) if (x.status === "rejected") console.error("ai-check delivery", id, x.reason);
    await cx.mutation(api.delivered, { secret, id, deliveredAt: Date.now(), ...(mail.status === "fulfilled" && mail.value ? { emailedAt: Date.now() } : {}) });
  } catch (e: any) {
    console.error("ai-check failed", id, e);
    await cx.mutation(api.retry, { secret, id, attempts, error: String(e?.message ?? e).slice(0, 300) }).catch(() => undefined);
  }
}
