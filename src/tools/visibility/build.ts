import { compareNames, matchSchool, positionOf, sameSite, schoolsIn } from "./match";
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

export function buildVisibility(s: SchoolInput, qs: Question[], answers: Answer[], date: string): VisibilityReport {
  const get = (q: string, tool: string) => answers.find((a) => a.q === q && a.tool === tool);
  const tally: { name: string; count: number; you?: boolean }[] = [];
  const sites = new Map<string, { domain: string; count: number; url: string }>();
  const ten = qs.filter((q) => !q.branded);

  const rows = ten.map((q) => ({
    id: q.id, short: q.short, text: q.text,
    cells: TOOLS.map(({ id: tool }): Cell => {
      const a = get(q.id, tool);
      if (!a?.ok) return { tool, named: null, place: null, cited: false };
      const m = matchSchool(a, s);
      // Other schools in this answer, each counted once however many ways it is written.
      const others: string[] = [];
      for (const n of schoolsIn(a, s.city)) {
        if ([s.school, ...(s.aliases ?? [])].some((x) => compareNames(x, n, s.city) === "yes") || n === m.similar) continue;
        if (a.places.some((p) => sameSite(p.domain, s.domain) && p.name === n)) continue;
        if (!others.some((o) => compareNames(o, n, s.city) === "yes")) others.push(n);
      }
      for (const n of others) {
        const t = tally.find((x) => compareNames(x.name, n, s.city) === "yes");
        if (t) { t.count++; if (n.length > t.name.length) t.name = n; }
        else tally.push({ name: n, count: 1 });
      }
      for (const d of new Set(a.links.map((l) => l.domain).filter(Boolean))) {
        const e = sites.get(d) ?? { domain: d, count: 0, url: a.links.find((l) => l.domain === d)!.url };
        e.count++;
        sites.set(d, e);
      }
      const place = m.named === "yes" ? 1 + others.filter((o) => { const p = positionOf(a, o); return p >= 0 && p < m.at; }).length : null;
      return { tool, named: m.named, place, cited: a.links.some((l) => sameSite(l.domain, s.domain)), ...(m.similar ? { similar: m.similar } : {}) };
    }),
  }));

  const cells = rows.flatMap((r) => r.cells).filter((c) => c.named !== null);
  const count = (f: (c: Cell) => boolean) => cells.filter(f).length;
  const named = count((c) => c.named === "yes");
  const places = cells.filter((c) => c.place).map((c) => c.place!);
  const others = tally.filter((t) => t.count > 1 || tally.length <= 6).sort((a, b) => b.count - a.count).slice(0, 6);
  const siteList = [...sites.values()].filter((x) => !sameSite(x.domain, s.domain)).sort((a, b) => b.count - a.count);

  return {
    tool: "ai-visibility", school: s.school, url: s.url, city: s.city, state: s.state, date,
    total: cells.length, named, unsure: count((c) => c.named === "unsure"), cited: count((c) => c.cited),
    avgPlace: places.length ? Math.round((places.reduce((a, b) => a + b, 0) / places.length) * 10) / 10 : null,
    byTool: TOOLS.map((t) => {
      const mine = cells.filter((c) => c.tool === t.id);
      return { tool: t.id, name: t.name, named: mine.filter((c) => c.named === "yes").length, total: mine.length, model: answers.find((a) => a.tool === t.id && a.model)?.model };
    }),
    rows,
    others: [...others, { name: s.school, count: named, you: true }].sort((a, b) => b.count - a.count || (a.you ? -1 : 1)),
    sites: siteList.slice(0, 6),
    said: TOOLS.map((t) => { const a = get("branded", t.id); return { tool: t.id, name: t.name, text: a?.ok ? opening(a.text) : null }; }),
    fixes: fixes(s, rows, siteList, count((c) => c.named === "unsure"), cells.length),
  };
}

/** The first few sentences of an answer, without headings, lists or tables. */
function opening(text: string): string {
  const clean = text.split(/\n+/).map((l) => l.trim()).filter((l) => l && !/^(#|\||[-*•]\s|\d+[.)]\s|---)/.test(l)).join(" ").replace(/[*_`]/g, "").replace(/\s+/g, " ");
  if (clean.length <= 420) return clean;
  const cut = clean.slice(0, 420);
  const end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "), cut.lastIndexOf("? "));
  return end > 160 ? cut.slice(0, end + 1) : `${cut.slice(0, cut.lastIndexOf(" "))}…`;
}

function fixes(s: SchoolInput, rows: VisibilityReport["rows"], sites: { domain: string; count: number }[], unsure: number, total: number) {
  const out: VisibilityReport["fixes"] = [];
  const profile = sites.find((x) => profileFor(x.domain));
  if (profile) {
    const name = siteName(profileFor(profile.domain)!);
    out.push({ title: `Claim and complete your profile on ${name}`, detail: "Check the grades, tuition, enrollment, photos and web address. Then ask a few happy families to leave a review there.", why: `AI tools used ${name} in ${profile.count} of ${total} answers.` });
  }
  if (unsure > 1) {
    out.push({ title: "Use one name everywhere", detail: `Make "${s.school}" match on your website, Google Business Profile, Facebook and every directory.`, why: `In ${unsure} answers we found a very similar name and couldn't tell if it was you. AI tools can have the same trouble.` });
  }
  const weak = rows
    .map((r) => { const got = r.cells.filter((c) => c.named !== null); return { r, asked: got.length, missed: got.filter((c) => c.named === "no").length }; })
    .filter((x) => x.missed > 0)
    .sort((a, b) => b.missed / b.asked - a.missed / a.asked);
  for (const w of weak) {
    if (out.length >= 3) break;
    const [title, detail] = w.r.id === "upper" && s.highest === "elementary" ? PRESCHOOL : PAGE_FIX[w.r.id];
    out.push({ title, detail, why: `${w.missed} of ${w.asked} AI tools left you out when we asked: "${w.r.text}"` });
  }
  const spare: VisibilityReport["fixes"] = [
    { title: "Keep your key facts current", detail: "Put this year's date on tuition, class sizes and accreditation, and update them every summer.", why: "AI tools repeat what they find, including old numbers." },
    { title: "Ask families for reviews", detail: "A few new reviews each season on Google and Niche give AI tools recent words from parents.", why: "Answers about schools often lean on reviews." },
    { title: "Check what AI tools say about you each quarter", detail: "Ask the same questions again and correct anything that's wrong at its source.", why: "Answers change from one run to the next." },
  ];
  while (out.length < 3) out.push(spare.shift()!);
  return out.slice(0, 3);
}
