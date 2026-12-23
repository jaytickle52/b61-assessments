import { dropGluedSources } from "./ask";
import { compareNames, matchSchool, positionOf, sameSite, schoolsIn, words } from "./match";
import { TOOLS, type Answer, type Cell, type Question, type SchoolInput, type VisibilityReport } from "./types";

// Turns the answers into counts and three next steps. Everything here is counted by code, so
// the same answers always give the same report.

/** Sites a school can add itself to or correct its profile on. */
const PROFILES: Record<string, string> = {
  "niche.com": "Niche",
  "greatschools.org": "GreatSchools",
  "privateschoolreview.com": "Private School Review",
  "acsi.org": "the ACSI school finder",
  "classicalchristian.org": "the Association of Classical Christian Schools",
  "yelp.com": "Yelp",
  "care.com": "Care.com",
  "winnie.com": "Winnie",
};
const siteName = (d: string) => PROFILES[d] ?? d;
const profileFor = (domain: string) => Object.keys(PROFILES).find((p) => sameSite(domain, p));

/** What to publish when AI tools leave the school out of a kind of question. */
const PAGE_FIX: Record<string, [string, string]> = {
  best: ["Give AI tools a clear summary of your school", "Put one plain paragraph near the top of your homepage: your school's name, city, grades, accreditation, enrollment and what sets you apart."],
  affordable: ["Publish your tuition in plain text", "Put this year's tuition for each grade on a page anyone can read, with the year in the heading. A PDF or a \"contact us for tuition\" line gives AI tools nothing to quote."],
  aid: ["Explain financial aid on its own page", "Say who qualifies, how much families typically receive, which state programs you accept, and when to apply."],
  elementary: ["Build out your elementary page", "Name the grades, class sizes, curriculum and a typical day, with your city in the heading."],
  upper: ["Build out your page for older students", "List courses, activities and where graduates go next, with your city in the heading."],
  academics: ["Put your academic results on the page", "Share test scores, courses, accreditation and graduate outcomes as text, with dates."],
  faith: ["Describe how you teach the Bible", "Say how often students have Bible class and chapel, what they study, and link your statement of faith."],
  safe: ["Say how you keep students safe and known", "Describe your security steps, how you handle bullying, and how teachers get to know each child."],
  small: ["State your class sizes", "Publish your average class size and student-teacher ratio. AI tools quote the schools that give a number."],
  moving: ["Write a page for families moving to town", "Cover the areas you serve, bus routes, mid-year enrollment and how to book a visit."],
};
const PRESCHOOL: [string, string] = ["Build out your preschool and kindergarten page", "Name the ages, hours, tuition and a typical day, with your city in the heading."];

export function buildVisibility(s: SchoolInput, qs: Question[], raw: Answer[], date: string): VisibilityReport {
  const answers = raw.map((a) => ({ ...a, text: dropGluedSources(a.text, a.links) })); // answers saved before this cleanup existed
  const get = (q: string, tool: string) => answers.find((a) => a.q === q && a.tool === tool);
  const tally: { name: string; count: number; first: number }[] = [];
  const sites = new Map<string, { domain: string; count: number; url: string }>();
  const ten = qs.filter((q) => !q.branded);
  const mine = (n: string) => [s.school, ...(s.aliases ?? [])].some((x) => compareNames(x, n, s.city) === "yes");
  // A similar name listed beside ours in two or more answers is a different school, not another way to write ours.
  const beside: { name: string; count: number }[] = [];
  for (const a of answers.filter((x) => x.ok && ten.some((q) => q.id === x.q))) {
    const names = schoolsIn(a, s.city);
    if (!names.some(mine)) continue;
    for (const n of names) if (compareNames(s.school, n, s.city) === "unsure") {
      const b = beside.find((x) => compareNames(x.name, n, s.city) === "yes");
      if (b) b.count++; else beside.push({ name: n, count: 1 });
    }
  }
  const siteOwner = new Map<string, string>();
  for (const a of answers) for (const p of a.places) if (p.domain && !siteOwner.has(p.domain)) siteOwner.set(p.domain, p.name.replace(/\s[-–|]\s.*$/, "").replace(/(School|Academy)\s.*\bCampus$/, "$1"));
  const namedIn = new Map<string, string[]>(); // question → schools named where ours wasn't

  const rows = ten.map((q) => ({
    id: q.id, short: q.short, text: q.text,
    cells: TOOLS.map(({ id: tool }): Cell => {
      const a = get(q.id, tool);
      if (!a?.ok) return { tool, named: null, place: null, cited: false };
      const m = matchSchool(a, s);
      if (m.named === "unsure" && m.similar && beside.some((b) => b.count > 1 && compareNames(b.name, m.similar!, s.city) === "yes")) { m.named = "no"; m.similar = undefined; }
      // Other schools in this answer, each counted once however many ways it is written.
      const others: string[] = [];
      for (const n of schoolsIn(a, s.city)) {
        if (mine(n) || n === m.similar) continue;
        if (a.places.some((p) => sameSite(p.domain, s.domain) && p.name === n)) continue;
        if (!others.some((o) => compareNames(o, n, s.city) === "yes")) others.push(n);
      }
      const spots = others.map((n) => ({ n, at: positionOf(a, n) })).filter((x) => x.at >= 0).sort((x, y) => x.at - y.at);
      const leader = spots[0] && !(m.named === "yes" && m.at <= spots[0].at) ? spots[0].n : null;
      if (m.named === "no") namedIn.set(q.id, [...(namedIn.get(q.id) ?? []), ...others]);
      for (const n of others) {
        const first = n === leader ? 1 : 0;
        const t = tally.find((x) => compareNames(x.name, n, s.city) === "yes");
        if (t) { t.count++; t.first += first; if (n.length > t.name.length) t.name = n; }
        else tally.push({ name: n, count: 1, first });
      }
      for (const d of new Set(a.links.map((l) => l.domain).filter(Boolean))) {
        const e = sites.get(d) ?? { domain: d, count: 0, url: a.links.find((l) => l.domain === d)!.url };
        e.count++;
        sites.set(d, e);
      }
      const place = m.named === "yes" ? 1 + spots.filter((o) => o.at < m.at).length : null;
      return { tool, named: m.named, place, cited: a.links.some((l) => sameSite(l.domain, s.domain)), ...(m.similar ? { similar: m.similar } : {}) };
    }),
  }));

  const cells = rows.flatMap((r) => r.cells).filter((c) => c.named !== null);
  const count = (f: (c: Cell) => boolean) => cells.filter(f).length;
  const named = count((c) => c.named === "yes");
  const places = cells.filter((c) => c.place).map((c) => c.place!);
  const others = tally.filter((t) => t.count > 1 || tally.length <= 6).sort((a, b) => b.count - a.count).slice(0, 6);
  const first = count((c) => c.place === 1);
  const siteList = [...sites.values()].filter((x) => !sameSite(x.domain, s.domain)).sort((a, b) => b.count - a.count);

  return {
    tool: "ai-visibility", version: 2, school: s.school, url: s.url, city: s.city, state: s.state, date,
    total: cells.length, named, unsure: count((c) => c.named === "unsure"), cited: count((c) => c.cited),
    avgPlace: places.length ? Math.round((places.reduce((a, b) => a + b, 0) / places.length) * 10) / 10 : null,
    topThree: count((c) => c.place !== null && c.place <= 3), first,
    byTool: TOOLS.map((t) => {
      const got = cells.filter((c) => c.tool === t.id);
      return { tool: t.id, name: t.name, named: got.filter((c) => c.named === "yes").length, total: got.length, model: answers.find((a) => a.tool === t.id && a.model)?.model };
    }),
    rows,
    others: [...others.map((o) => ({ ...o, you: false })), { name: s.school, count: named, first, you: true }].sort((a, b) => b.count - a.count || (a.you ? -1 : 1)).map(({ you, ...o }) => (you ? { ...o, you } : o)),
    sites: siteList.slice(0, 8).map((x) => ({ ...x, kind: profileFor(x.domain) ? "School directory" : siteOwner.get(x.domain) })),
    said: TOOLS.map((t) => { const a = get("branded", t.id); return { tool: t.id, name: t.name, text: a?.ok ? opening(a.text, words(s.school)[0]) : null }; }),
    fixes: fixes(s, rows, siteList, count((c) => c.named === "unsure"), cells.length, namedIn, tally.map((t) => t.name), ownProfile(s, answers)),
  };
}

/** The first sentences that describe the school, without headings, addresses, asides or lead-ins to a list. */
function opening(text: string, lead: string): string {
  const lines = text.split(/\n+/).map((l) => l.replace(/[*_`]/g, "").trim()).filter((l) => l && !/^(#|\||[-•]\s|\d+[.)]\s|---|\()/.test(l) && /[.!?:]["”)]?$/.test(l));
  const about = lines.filter((l) => words(l).includes(lead) || /^(?:my |short )?(?:initial |overall )?assessment:/i.test(l));
  const sentences = (about.length ? about : lines).flatMap((l) => l.split(/(?<=[a-z0-9)%"”][.!?])\s+(?=[A-Z"“])/)).map((x) => x.replace(/^(?:My |Short |Initial )?(?:initial |overall )?(?:assessment|answer|verdict):\s*/i, "").replace(/\s+/g, " ").trim())
    .filter((x) => x.length > 25 && !/[:?]$/.test(x) && !/ · |\(\d{3}\)\s?\d{3}|here'?s what I found|\bwebsite:|^I (?:can|could) |^(?:However|To determine)\b.*\bI'd\b/i.test(x));
  let out = "";
  for (const x of sentences) {
    if (out && out.length + x.length > 400) break;
    out += (out ? " " : "") + x;
  }
  if (out.length <= 480) return out || text.replace(/[*_`#|]/g, "").replace(/\s+/g, " ").trim().slice(0, 300);
  const cut = out.slice(0, 440);
  return `${cut.slice(0, cut.lastIndexOf(" "))}…`;
}

/** The school's own page on a directory, when an answer about the school linked to it. */
function ownProfile(s: SchoolInput, answers: Answer[]) {
  const telling = words(s.school).join("-");
  const lead = words(s.school)[0];
  const tail = new RegExp(`^(.+)-${s.state.toLowerCase()}$`);
  const seen = new Map<string, { url: string; slug: string; count: number }>();
  for (const a of answers.filter((x) => x.q === "branded")) for (const l of a.links) {
    if (!sameSite(l.domain, "niche.com")) continue;
    const slug = l.url.match(/niche\.com\/k12\/([a-z0-9-]+)\/?/)?.[1];
    if (!slug || !tail.test(slug) || !slug.startsWith(`${lead}-`)) continue;
    const e = seen.get(slug) ?? { url: `https://www.niche.com/k12/${slug}/`, slug, count: 0 };
    e.count++;
    seen.set(slug, e);
  }
  const best = [...seen.values()].sort((a, b) => b.count - a.count)[0];
  if (!best) return null;
  const at = `-${words(s.city).join("-")}-${s.state.toLowerCase()}`;
  // Only when the listing ends in the school's own city can we tell the name from the place.
  const listed = best.slug.endsWith(at) ? best.slug.slice(0, -at.length) : null;
  const differs = listed && !listed.startsWith(telling) && compareNames(listed.replace(/-/g, " "), s.school, s.city) !== "yes";
  return { url: best.url, listedAs: differs ? listed!.split("-").map((x) => x[0].toUpperCase() + x.slice(1)).join(" ") : null };
}

const list = (x: string[]) => (x.length < 2 ? x.join("") : `${x.slice(0, -1).join(", ")} and ${x[x.length - 1]}`);

function fixes(s: SchoolInput, rows: VisibilityReport["rows"], sites: { domain: string; count: number }[], unsure: number, total: number, namedIn: Map<string, string[]>, known: string[], profile: ReturnType<typeof ownProfile>) {
  const out: VisibilityReport["fixes"] = [];
  if (profile?.listedAs || unsure > 1) {
    out.push({
      title: "Use one name everywhere",
      detail: `Make "${s.school}" match on your website, Google Business Profile, Facebook and every directory.`,
      why: profile?.listedAs ? `Niche appears to list you as "${profile.listedAs}." Two names make it harder for AI tools to connect the facts about you.` : `In ${unsure} answers we found a very similar name and couldn't tell if it was you. AI tools can have the same trouble.`,
      ...(profile?.listedAs ? { link: { url: profile.url, label: "See the listing" } } : {}),
    });
  }
  // The questions where the school does worst: left out first, then listed far down.
  const weak = rows
    .map((r) => {
      const got = r.cells.filter((c) => c.named !== null), missed = got.filter((c) => c.named === "no").length;
      const places = got.filter((c) => c.place).map((c) => c.place!);
      const low = places.filter((p) => p > 3);
      return { r, asked: got.length, missed, low, score: (missed * 12 + low.reduce((a, b) => a + Math.min(b, 11), 0)) / Math.max(1, got.length) };
    })
    .filter((x) => x.missed > 0 || x.low.length > 1)
    .sort((a, b) => b.score - a.score);
  for (const w of weak) {
    if (out.length >= 2) break;
    const [title, detail] = w.r.id === "upper" && s.highest === "elementary" ? PRESCHOOL : PAGE_FIX[w.r.id];
    const asked = `when we asked, "${w.r.text}"`;
    if (w.missed) {
      const counts = known.map((name) => ({ name, n: (namedIn.get(w.r.id) ?? []).filter((x) => compareNames(x, name, s.city) === "yes").length })).filter((x) => x.n).sort((a, b) => b.n - a.n).slice(0, 2);
      out.push({ title, detail, why: `${w.missed} of ${w.asked} AI tools left you out ${asked}${counts.length ? ` ${w.missed > 1 ? "They" : "It"} named ${list(counts.map((x) => x.name))} instead.` : ""}` });
    } else out.push({ title, detail, why: `${w.low.length} of ${w.asked} AI tools listed at least three schools ahead of you ${asked}` });
  }
  const directory = sites.find((x) => profileFor(x.domain));
  if (directory && out.length < 3) {
    const own = profile && sites.find((x) => sameSite(x.domain, "niche.com"));
    const name = own ? "Niche" : siteName(profileFor(directory.domain)!);
    out.push({
      title: `Check your profile on ${name}`,
      detail: "Make sure the name, grades, tuition, enrollment and web address are right. Then ask a few happy families to leave a review there.",
      why: `AI tools linked to ${name} in ${(own || directory).count} of ${total} answers.`,
      ...(own && !profile.listedAs ? { link: { url: profile.url, label: `Open your ${name} profile` } } : {}),
    });
  }
  const spare: VisibilityReport["fixes"] = [
    { title: "Keep your key facts current", detail: "Put this year's date on tuition, class sizes and accreditation, and update them every summer.", why: "AI tools repeat what they find, including old numbers." },
    { title: "Ask families for reviews", detail: "A few new reviews each season on Google and Niche give AI tools recent words from parents.", why: "Answers about schools often lean on reviews." },
    { title: "Check what AI tools say about you each quarter", detail: "Ask the same questions again and correct anything that's wrong at its source.", why: "Answers change from one run to the next." },
  ];
  while (out.length < 3) out.push(spare.shift()!);
  return out.slice(0, 3);
}
