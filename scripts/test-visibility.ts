// Offline checks for the AI visibility check. School names and answers here are made up.
import assert from "node:assert/strict";
import { parseAnswer, plainMarkdown } from "../src/tools/visibility/ask";
import { compareNames, matchSchool, schoolsIn } from "../src/tools/visibility/match";
import { questions } from "../src/tools/visibility/questions";
import { buildVisibility } from "../src/tools/visibility/build";
import { renderVisibility } from "../src/render/visibility";
import { TOOLS } from "../src/tools/visibility/types";
import type { Answer, SchoolInput } from "../src/tools/visibility/types";

const school = (name: string, domain = "example-school.org", aliases: string[] = []): SchoolInput => ({ school: name, url: `https://${domain}/`, domain, city: "Riverton", state: "GA", highest: "high", aliases });
const answer = (text: string, places: [string, string][] = [], links: string[] = []) =>
  parseAnswer("best", "chatgpt", { items: [
    { type: "chat_gpt_text", markdown: text, sources: links.map((url) => ({ url, title: "" })) },
    ...(places.length ? [{ type: "chat_gpt_local_businesses", items: places.map(([title, url]) => ({ title, url })) }] : []),
  ] });
const named = (text: string, s: SchoolInput, places: [string, string][] = [], links: string[] = []) => matchSchool(answer(text, places, links), s).named;

let n = 0;
const is = (got: unknown, want: unknown, what: string) => { n++; assert.deepEqual(got, want, what); };

// Names
is(compareNames("Oakmont Christian School", "The Oakmont Christian School"), "yes", "leading The");
is(compareNames("Oakmont Christian", "Oakmont Christian School"), "yes", "missing suffix");
is(compareNames("St. Brendan's School", "Saint Brendans School"), "yes", "saint and apostrophe");
is(compareNames("Boyd-Harris School", "Boyd Harris School"), "yes", "hyphen");
is(compareNames("Trinity Christian School", "Trinity Christian Academy"), "unsure", "different suffix");
is(compareNames("Grace Academy", "Grace Baptist Academy"), "unsure", "shorter form");
is(compareNames("Grace Catholic School", "Grace Baptist School"), "no", "different tradition");
is(compareNames("Riverton Christian Academy", "Riverton Classical Academy", "Riverton"), "no", "city-named schools must match in full");
is(compareNames("Christ the King Cathedral School", "Christ the King Diocesan Schools"), "unsure", "two shared words");
is(compareNames("Oakmont Christian School", "Riverton Christian School", "Riverton"), "no", "unrelated");

// Answers
is(named("**1\\. Oakmont Christian School (OCS)**\n\nGood.", school("Oakmont Christian School")), "yes", "bold numbered");
is(named("| School | Grades |\n|---|---|\n| Oakmont Christian | K-12 |", school("Oakmont Christian School")), "yes", "table short name");
is(named("| School | Why |\n|---|---|\n| Lakeview Park | chapel |", school("Lakeview Park Christian School")), "yes", "table name without Christian");
is(named("Families also like Oakmont Christian for its arts.", school("Oakmont Christian School")), "yes", "short name in a sentence");
is(named("**New Oakmont Christian School** is a good fit.", school("Oakmont Christian School")), "unsure", "longer name that contains ours");
is(named("**Trinity Christian Academy** stands out.", school("Trinity Christian School")), "unsure", "suffix differs");
is(named("**Trinity Christian Academy** stands out.", school("Trinity Christian School", "trinityriverton.org"), [["Trinity Christian Academy", "https://tca-other.org/"]]), "no", "card shows another school's site");
is(named("**Trinity** stands out.", school("Trinity Christian School", "trinityriverton.org"), [["Trinity Upper Campus", "http://www.trinityriverton.org/about"]]), "yes", "card shows our site");
is(named("**Riverton Classical Academy** stands out.", school("Riverton Christian Academy")), "no", "near miss is a no");
is(named("Nothing here. ![Oakmont Christian School](https://img.example/x.png)", school("Oakmont Christian School")), "no", "image alt text doesn't count");
is(named("A few choices are listed here.", school("Oakmont Christian School"), [], ["https://www.example-school.org/tuition"]), "unsure", "linked without a name we know");
is(named("**OCS Riverton** is popular.", school("Oakmont Christian School", "x.org", ["OCS Riverton"])), "yes", "homepage alias");
is(named("**Heritage Christian Schools** has two campuses.", school("Heritage Christian School")), "yes", "plural");
is(schoolsIn(answer("## Best Christian Schools in Riverton\n**Oakmont Christian School**\n**All Saints Episcopal School**\n**Our Lady of Grace Catholic School**\n**Christian schools offering financial aid**\nSee Private School Review.")), ["Oakmont Christian School", "All Saints Episcopal School", "Our Lady of Grace Catholic School"], "other schools");
is(plainMarkdown("Tell me more -> What is tuition?\nKeep [this](https://a.b/c_(d))."), "Keep this.", "follow-ups and links");

// Questions
const q = questions(school("Oakmont Christian School"));
is(q.length, 11, "ten and one");
is(q.filter((x) => !x.branded && x.text.includes("Oakmont")).length, 0, "the ten never name the school");
is(questions({ ...school("X School"), highest: "elementary" })[4].short, "Preschool", "no high school question for an elementary school");

// Counts and report
{
  const s = school("Oakmont Christian School", "oakmont.example");
  const qs = questions(s);
  const link = (url: string) => ({ url, domain: new URL(url).hostname.replace(/^www\./, ""), title: "" });
  const all: Answer[] = qs.flatMap((x) => TOOLS.map(({ id }): Answer => {
    const base = { q: x.id, tool: id, ok: true, links: [] as Answer["links"], places: [] as Answer["places"], text: "**Lakeside Christian School**\n**Trinity Academy**" };
    if (x.id === "best") return { ...base, text: "**Lakeside Christian School**\n**Oakmont Christian**\n**Trinity Academy**", links: [link("https://www.oakmont.example/about"), link("https://www.niche.com/k12/oakmont")] };
    if (x.id === "aid" && id === "gemini") return { ...base, ok: false, text: "", error: "timeout" };
    if (x.id === "faith" && id === "chatgpt") return { ...base, text: "**Oakmont Christian Academy** has daily Bible class." };
    if (x.branded) return { ...base, text: "Oakmont is <script>alert(1)</script> a K-12 school." };
    return base;
  }));
  const r = buildVisibility(s, qs, all, "2026-01-15");
  is([r.total, r.named, r.unsure, r.cited, r.avgPlace], [29, 3, 1, 3, 2], "totals leave out the failed answer and the branded question");
  is(r.others[0], { name: "Lakeside Christian School", count: 28 }, "most named");
  is(r.others.find((o) => o.you)?.count, 3, "your own count");
  is(r.fixes.length, 3, "three fixes");
  is(r.fixes[0].title, "Claim and complete your profile on Niche", "directory first");
  const html = renderVisibility(r);
  is(html.includes("<script"), false, "answers are escaped");
  is(html.includes("3 of 29"), true, "count on the cover");
}

console.log(`${n} checks passed`);
