import { Resend } from "resend";
import type { SchoolInput, VisibilityReport } from "../tools/visibility/types";

// GHL and email for the AI Visibility Report. Tags are added with their own call: sending tags
// in an upsert replaces every tag an existing contact has.

type Contact = { name: string; email: string; role?: string };
const API = "https://services.leadconnectorhq.com";

async function ghl(method: string, path: string, body: unknown) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { Authorization: `Bearer ${process.env.GHL_API_KEY}`, Version: "2021-07-28", "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`GHL ${method} ${path.replace(/[A-Za-z0-9]{15,}/, "…")} ${res.status}`);
  return res.json().catch(() => ({}));
}

/** Runs as soon as someone leaves an email, so we keep the lead even if the report fails. */
export async function saveLead(c: Contact, s: SchoolInput): Promise<string | undefined> {
  if (!process.env.GHL_API_KEY || !process.env.GHL_LOCATION_ID) return;
  const [firstName, ...rest] = c.name.trim().split(/\s+/);
  const r: any = await ghl("POST", "/contacts/upsert", { locationId: process.env.GHL_LOCATION_ID, email: c.email });
  const id: string | undefined = r.contact?.id;
  if (!id) return;
  // Anyone can type a client's email, so a contact we already have keeps its details. The note has what was entered.
  const steps = [ghl("POST", `/contacts/${id}/tags`, { tags: ["lead-magnet:ai-visibility"] })];
  if (r.new) steps.push(ghl("PUT", `/contacts/${id}`, { firstName, ...(rest.length ? { lastName: rest.join(" ") } : {}), companyName: s.school, website: s.url, source: "AI Visibility Report" }));
  for (const x of await Promise.allSettled(steps)) if (x.status === "rejected") console.error("ai-check GHL", x.reason); // the contact is saved, so carry on
  return id;
}

/** Adds the result to the contact. The second tag is what the follow-up workflow waits for. */
export async function noteResult(id: string, c: Contact, r: VisibilityReport, link: string) {
  const lines = [`AI Visibility Report for ${r.school} (${r.city}, ${r.state})`, `Named in ${r.named} of ${r.total} answers, first three in ${r.topThree}, listed first in ${r.first}.`, `Top recommendation: ${r.fixes[0].title}`, `Entered by: ${c.name}${c.role ? `, ${c.role}` : ""}`, link];
  await ghl("POST", `/contacts/${id}/notes`, { body: lines.join("\n") });
  await ghl("POST", `/contacts/${id}/tags`, { tags: ["ai-visibility:report-ready"] });
}

/** Keeps the form from being used to send someone else a link from our address. */
export const hasLink = (t: string) => /https?:|www\.|[/@\\]|[\w-]\.(com|net|org|edu|io|co|info|biz|xyz|ru|cn|top|site|online|link|app|dev|me)\b/i.test(t);

export function reportEmail(c: Contact, r: VisibilityReport, link: string) {
  const first = hasLink(c.name) ? "there" : c.name.trim().split(/\s+/)[0] || "there";
  const result = r.named
    ? `AI tools named ${r.school} in ${r.named} of ${r.total} answers. You were among the first three schools in ${r.topThree}.`
    : `AI tools didn't name ${r.school} in any of the ${r.total} answers we collected.`;
  return {
    subject: `Your AI Visibility Report: ${r.school}`,
    text: [
      `Hi ${first},`,
      `Your AI Visibility Report for ${r.school} is ready:\n${link}`,
      `${result} The report shows which schools were named instead, and three things to do next.`,
      `Take a minute with the section on what they say about you by name. If something there is wrong, families may be reading it too.`,
      `If you have a question about anything in it, just reply. It comes straight to me.`,
      `Jay Tickle\nBanner 61`,
    ].join("\n\n"),
  };
}

// AI_CHECK_EMAIL_MODE: "off", "test" (default: every email goes to TEST_EMAIL) or "live". Kept
// apart from EMAIL_MODE so turning on one tool's email never turns on the other's.
export async function emailVisibility(c: Contact, r: VisibilityReport, link: string): Promise<boolean> {
  const mode = process.env.AI_CHECK_EMAIL_MODE ?? "test";
  if (!["test", "live"].includes(mode) || !process.env.RESEND_API_KEY) return false;
  const { subject, text } = reportEmail(c, r, link);
  const { error } = await new Resend(process.env.RESEND_API_KEY).emails.send({
    from: process.env.REPORT_FROM ?? "Jay Tickle <jay@banner61.com>",
    to: [mode === "live" ? c.email : process.env.TEST_EMAIL ?? "jay@banner61.com"],
    replyTo: process.env.REPORT_REPLY_TO ?? "jay@banner61.com",
    subject: mode === "test" ? `[TEST for ${c.email}] ${subject}` : subject,
    text,
  });
  if (error) throw new Error(`Resend: ${error.message}`);
  return true;
}
