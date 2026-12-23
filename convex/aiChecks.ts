import { ConvexError, v } from "convex/values";
import { mutation, query, internalAction, internalMutation } from "./_generated/server";
import { internal } from "./_generated/api";

// AI Visibility Report jobs. Every public function needs WORKER_SECRET, so the spending limits
// below can't be skipped by calling Convex directly from a browser.

const DAY = 86_400_000;
const REUSE_DAYS = 30;
const STARTS_PER_IP = 5; // schools one visitor can try in a day
const STARTS_PER_DAY = 200; // opening questions, about half a cent each
const REPORTS_PER_DAY = 40; // full reports, about $0.15 each, so at most about $6 a day
const EMAILS_PER_DAY = 100; // all reports, reused ones included
const MAX_ATTEMPTS = 2;

// Messages meant for the visitor are ConvexErrors: production hides the text of any other error.
const secret = v.string();
function assertWorker(s: string) {
  if (!process.env.WORKER_SECRET || s !== process.env.WORKER_SECRET) throw new Error("Not authorized");
}
const newToken = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
const byToken = (ctx: any, token: string) => ctx.db.query("aiChecks").withIndex("by_token", (q: any) => q.eq("token", token)).first();

export const start = mutation({
  args: { secret, input: v.any(), key: v.string(), ip: v.optional(v.string()) },
  handler: async (ctx, a) => {
    assertWorker(a.secret);
    const now = Date.now();
    if (a.ip) {
      const mine = await ctx.db.query("aiChecks").withIndex("by_ip", (q) => q.eq("ip", a.ip).gt("createdAt", now - DAY)).take(STARTS_PER_IP);
      if (mine.length >= STARTS_PER_IP) throw new ConvexError("You've checked several schools today. Please try again tomorrow, or email jay@banner61.com.");
    }
    const today = await ctx.db.query("aiChecks").withIndex("by_created", (q) => q.gt("createdAt", now - DAY)).take(STARTS_PER_DAY);
    if (today.length >= STARTS_PER_DAY) throw new ConvexError("We've hit today's limit for free checks. Please try again tomorrow.");

    const recent = await ctx.db
      .query("aiChecks").withIndex("by_key", (q) => q.eq("key", a.key).gt("createdAt", now - REUSE_DAYS * DAY))
      .filter((q) => q.and(q.eq(q.field("status"), "ready"), q.eq(q.field("paidRun"), true)))
      .order("desc").first();
    const token = newToken();
    const base = { token, key: a.key, input: a.input, ip: a.ip, attempts: 0, createdAt: now };
    if (recent) {
      await ctx.db.insert("aiChecks", { ...base, status: "first", first: recent.first, done: recent.done, report: recent.report });
      return token;
    }
    const id = await ctx.db.insert("aiChecks", { ...base, status: "asking", done: 0 });
    await ctx.scheduler.runAfter(0, internal.aiChecks.dispatch, { id });
    await ctx.scheduler.runAfter(330_000, internal.aiChecks.checkUp, { id, status: "asking", attempts: 0 });
    return token;
  },
});

/** The visitor left an email: run the remaining questions, or hand over a recent report. */
export const unlock = mutation({
  args: { secret, token: v.string(), contact: v.object({ name: v.string(), email: v.string(), role: v.optional(v.string()) }) },
  handler: async (ctx, a) => {
    assertWorker(a.secret);
    const c = await byToken(ctx, a.token);
    if (!c) throw new ConvexError("We couldn't find that check. Please start again.");
    if (c.status !== "first") return; // a second click, or already running
    const now = Date.now();
    if (c.createdAt < now - 2 * DAY) throw new ConvexError("We've closed that check because it's more than two days old. Please start again.");
    const sent = await ctx.db.query("aiChecks").withIndex("by_unlocked", (q) => q.gt("unlockedAt", now - DAY)).take(EMAILS_PER_DAY);
    if (sent.length >= EMAILS_PER_DAY) throw new ConvexError("We've hit today's limit for free reports. Please try again tomorrow, or email jay@banner61.com.");
    if (!c.report) {
      const today = await ctx.db.query("aiChecks").withIndex("by_unlocked", (q) => q.gt("unlockedAt", now - DAY)).filter((q) => q.eq(q.field("paidRun"), true)).take(REPORTS_PER_DAY);
      if (today.length >= REPORTS_PER_DAY) throw new ConvexError("We've hit today's limit for free reports. Please try again tomorrow, or email jay@banner61.com.");
    }
    await ctx.db.patch(c._id, { contact: a.contact, unlockedAt: now, paidRun: !c.report, status: "running", attempts: 0 });
    await ctx.scheduler.runAfter(0, internal.aiChecks.dispatch, { id: c._id });
    await ctx.scheduler.runAfter(330_000, internal.aiChecks.checkUp, { id: c._id, status: "running", attempts: 0 });
  },
});

export const dispatch = internalAction({
  args: { id: v.id("aiChecks") },
  handler: async (_ctx, { id }) => {
    const res = await fetch(`${process.env.APP_URL}/api/ai-check/run`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.WORKER_SECRET}` },
      body: JSON.stringify({ id }),
    });
    if (!res.ok) throw new Error(`Worker refused job: ${res.status}`);
  },
});

/** If a run stopped without saying so, start it once more, then give up. */
export const checkUp = internalMutation({
  args: { id: v.id("aiChecks"), status: v.string(), attempts: v.number() },
  handler: async (ctx, { id, status, attempts }) => {
    const c = await ctx.db.get(id);
    if (!c || c.status !== status || c.attempts !== attempts) return;
    await again(ctx, c, "The run stopped before it finished");
  },
});
async function again(ctx: any, c: any, error: string) {
  const attempts = c.attempts + 1;
  if (attempts >= MAX_ATTEMPTS) return ctx.db.patch(c._id, { status: "failed", attempts, error });
  await ctx.db.patch(c._id, { attempts, error });
  await ctx.scheduler.runAfter(5_000, internal.aiChecks.dispatch, { id: c._id });
  await ctx.scheduler.runAfter(330_000, internal.aiChecks.checkUp, { id: c._id, status: c.status, attempts });
}

/** What the waiting page may see. Never the contact or the report. */
export const status = query({
  args: { secret, token: v.string() },
  handler: async (ctx, a) => {
    assertWorker(a.secret);
    const c = await byToken(ctx, a.token);
    return c && { status: c.status, done: c.done, first: c.first ?? null, school: c.input.school, unlocked: !!c.unlockedAt };
  },
});

export const report = query({
  args: { secret, token: v.string() },
  handler: async (ctx, a) => {
    assertWorker(a.secret);
    const c = await byToken(ctx, a.token);
    return c?.status === "ready" ? c.report : null;
  },
});

// ----- Used by the worker -----

export const get = query({
  args: { secret, id: v.id("aiChecks") },
  handler: async (ctx, a) => {
    assertWorker(a.secret);
    const check = await ctx.db.get(a.id);
    const answers = await ctx.db.query("aiAnswers").withIndex("by_check", (q) => q.eq("check", a.id)).collect();
    return check && { check, answers: answers.map((x) => x.answer) };
  },
});

export const addAnswer = mutation({
  args: { secret, id: v.id("aiChecks"), answer: v.any() },
  handler: async (ctx, a) => {
    assertWorker(a.secret);
    const had = await ctx.db.query("aiAnswers").withIndex("by_check", (q) => q.eq("check", a.id)).filter((q) => q.and(q.eq(q.field("answer.q"), a.answer.q), q.eq(q.field("answer.tool"), a.answer.tool))).first();
    if (had) return;
    await ctx.db.insert("aiAnswers", { check: a.id, answer: a.answer });
    const c = await ctx.db.get(a.id);
    if (c) await ctx.db.patch(a.id, { done: c.done + 1 });
  },
});

export const firstDone = mutation({
  args: { secret, id: v.id("aiChecks"), first: v.any() },
  handler: async (ctx, a) => {
    assertWorker(a.secret);
    const c = await ctx.db.get(a.id);
    if (c?.status === "asking") await ctx.db.patch(a.id, { first: a.first, status: "first" }); // a late second run must not reopen the email form
  },
});

export const finish = mutation({
  args: { secret, id: v.id("aiChecks"), report: v.any() },
  handler: async (ctx, a) => (assertWorker(a.secret), ctx.db.patch(a.id, { report: a.report, status: "ready", error: undefined })),
});

export const retry = mutation({
  args: { secret, id: v.id("aiChecks"), attempts: v.number(), error: v.string() },
  handler: async (ctx, a) => {
    assertWorker(a.secret);
    const c = await ctx.db.get(a.id);
    if (c && c.attempts === a.attempts && (c.status === "asking" || c.status === "running")) await again(ctx, c, a.error);
  },
});

export const delivered = mutation({
  args: { secret, id: v.id("aiChecks"), ghlContactId: v.optional(v.string()), emailedAt: v.optional(v.number()), deliveredAt: v.optional(v.number()) },
  handler: async (ctx, { secret: s, id, ...rest }) => (assertWorker(s), ctx.db.patch(id, Object.fromEntries(Object.entries(rest).filter(([, x]) => x !== undefined)))),
});
