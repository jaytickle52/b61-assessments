import type { Answer, Named, SchoolInput } from "./types";

// Decides whether an answer names a school. Order of evidence: a map card or link carrying the
// school's own web address, then its name. When only a similar name appears we say "unsure"
// rather than tell a school it is missing.

const SUFFIX = new Set(["school", "schools", "academy", "inc"]);
const GENERIC = new Set([
  "christian", "catholic", "baptist", "lutheran", "methodist", "presbyterian", "episcopal", "classical", "preparatory", "prep",
  "day", "high", "middle", "elementary", "lower", "upper", "junior", "senior", "college", "preschool", "k12", "of", "the", "at", "and", "in", "for", "a",
]);
const ORG = "School|Schools|Academy|Preparatory|Prep|Seminary|Montessori";

/** Lowercase words with punctuation, accents and spelling variants evened out. */
export function words(s: string): string[] {
  return s
    .normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[’'`´]/g, "")
    .replace(/&/g, " and ")
    .replace(/\bst\.?(?=\s)/g, "saint")
    .replace(/\bmt\.?(?=\s)/g, "mount")
    .replace(/\bk\s*[-–]\s*12\b/g, "k12")
    .replace(/\bprep\b/g, "preparatory")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean);
}

/** A name without "The", anything in brackets, or a trailing ", City". */
export function nameWords(name: string): string[] {
  const w = words(name.replace(/\([^)]*\)/g, " ").replace(/,.*$/, "").replace(/\s[|–—-]\s.*$/, ""));
  return w[0] === "the" ? w.slice(1) : w;
}
const split = (w: string[]) => {
  let n = w.length;
  while (n > 1 && SUFFIX.has(w[n - 1])) n--;
  return { core: w.slice(0, n), suffix: w[n]?.replace(/schools/, "school") };
};

/** Same school, maybe the same school, or different schools, going by name alone. */
export function compareNames(a: string, b: string, city = ""): Named {
  const wa = nameWords(a), wb = nameWords(b);
  if (!wa.length || !wb.length) return "no";
  if (wa.join("") === wb.join("")) return "yes"; // also catches "Life Way" and "Lifeway"
  const A = split(wa), B = split(wb);
  if (A.core.join("") === B.core.join("")) {
    // "Southside Christian" is Southside Christian School. "Trinity Academy" and "Trinity School" may not be the same.
    if (A.suffix && B.suffix && A.suffix !== B.suffix) return "unsure";
    return A.core.length > 1 || !isGeneric(A.core[0], city) ? (A.core.length > 1 ? "yes" : "unsure") : "no";
  }
  // The words that tell schools apart. With none left (Greenville Christian School), names must match in full.
  const da = A.core.filter((x) => !isGeneric(x, city)), db = B.core.filter((x) => !isGeneric(x, city));
  if (!da.length || !db.length) return "no";
  const [small, big] = da.length <= db.length ? [da, db] : [db, da];
  const shared = small.filter((x) => big.includes(x)).length;
  // Two shared telling words ("Christ the King Cathedral", "Christ the King Diocesan") are too close to rule out.
  if (shared < small.length && !(shared >= 2 && shared * 2 > small.length)) return "no";
  // "Grace Academy" and "Grace Baptist Academy" may be one school. "Grace Catholic" and "Grace Baptist" are two.
  const faith = (w: string[]) => w.filter((x) => ["catholic", "baptist", "lutheran", "methodist", "presbyterian", "episcopal"].includes(x)).join();
  if (faith(A.core) && faith(B.core) && faith(A.core) !== faith(B.core)) return "no";
  return "unsure";
}
const isGeneric = (w: string, city: string) => GENERIC.has(w) || words(city).includes(w);

/** Index of a name in normalized text, on whole words, or -1. */
function find(text: string, name: string[]): number {
  return ` ${text} `.indexOf(` ${name.join(" ")} `);
}

const NOT_A_SCHOOL = /\b(review|reviews|best|top|other|compare|comparison|find|public|districts?|guide|options?|notable|these|this|that|your|our(?! (?:lady|savior|saviour|redeemer|shepherd))|their|which|what|how|why|when|private|local|area|several|many|most|some|all(?! saints)|each|any|every|week|day of|scholarships?|association|and the|niche|greatschools|programs?|if|for|with|strong|strongest|affordable|former|nearby|and high|a christian)\b/i;

/** School names an answer puts in its structure (headings, bold, first table column, map cards) or its sentences. */
export function schoolsIn(a: Answer, city = ""): string[] {
  const found: string[] = [];
  const add = (raw: string) => {
    const name = raw
      .replace(/[*_`#]/g, "")
      .replace(/^\s*(?:\d+[.)]|[-•–—])\s*/, "")
      .replace(/\([^)]*\)/g, " ")
      .replace(/\s[–—|:-]\s.*$/, "")
      .replace(/:.*$/, "")
      .replace(/,.*$/, "")
      .replace(/^(?:(?:the|and|of|&)\s+)+/i, "")
      .replace(/\s+/g, " ")
      .replace(/[\s.;]+$/, "")
      .trim();
    const w = name.split(" ");
    if (w.length < 2 || w.length > 8 || !/^[A-Z0-9]/.test(name) || NOT_A_SCHOOL.test(name)) return;
    if (!new RegExp(`\\b(?:${ORG}|Christian|Catholic|Lutheran|Classical)\\b`).test(name)) return;
    if (w.some((x) => /^[a-z]/.test(x) && !/^(?:of|the|and|at|in|for|on|de|la)$/.test(x))) return; // a sentence, not a name
    if (/\b(?:Church|University|College|Conference|Diocese|Education|Curriculum|Values|Environment|Faith|Worldview)$/.test(name)) return;
    const plural = /\bSchools$/.test(name); // "Heritage Christian Schools" is one school, "Boise Christian Schools" is a heading
    if (nameWords(name).every((x) => SUFFIX.has(x) || (plural ? isGeneric(x, city) : GENERIC.has(x)))) return;
    if (!found.some((f) => nameWords(f).join() === nameWords(name).join())) found.push(name);
  };
  for (const p of a.places) add(p.name);
  for (const line of a.text.split("\n")) {
    if (/^\s*\|/.test(line)) { const c = line.split("|").map((x) => x.trim()).filter(Boolean); if (c[0]) add(c[0]); }
    else if (/^\s*#/.test(line)) add(line);
    for (const m of line.matchAll(/\*\*([^*]+)\*\*/g)) add(m[1]);
    // Runs of capitalized words ending in School, Academy or Prep. Case-sensitive on purpose.
    const run = new RegExp(`\\b(?:(?:[A-Z][\\w’'.&-]*|of|the|and|&)\\s+){1,6}(?:${ORG})\\b(?!s)`, "g");
    for (const m of line.replace(/\*\*/g, "").matchAll(run)) add(m[0]);
  }
  return found;
}

/** Bold phrases, headings and table cells, exactly as written. */
function entries(a: Answer): string[] {
  const out: string[] = [];
  for (const line of a.text.split("\n")) {
    if (/^\s*\|/.test(line)) out.push(...line.split("|").map((x) => x.replace(/\*/g, "").trim()));
    else if (/^\s*#/.test(line)) out.push(line.replace(/^[\s#\d.]+/, ""));
    for (const m of line.matchAll(/\*\*(?:\d+[.)]\s*)?([^*]+)\*\*/g)) out.push(m[1]);
  }
  return out.filter(Boolean);
}

export interface Match { named: Named; at: number; similar?: string }

/** Where a name starts in the answer, for ordering. Map cards without text come last. */
export function positionOf(a: Answer, name: string): number {
  const text = words(a.text).join(" ");
  const full = nameWords(name);
  const i = find(text, full);
  const { core } = split(full);
  const j = core.length > 1 ? find(text, core) : -1;
  const at = [i, j].filter((x) => x >= 0);
  if (at.length) return Math.min(...at);
  const p = a.places.findIndex((x) => compareNames(x.name, name) === "yes");
  return p >= 0 ? text.length + p : -1;
}

export const sameSite = (domain: string, own: string) => !!own && (domain === own || domain.endsWith(`.${own}`));

export function matchSchool(a: Answer, s: SchoolInput): Match {
  // 1. A map card with the school's own web address is the school, whatever the card calls it.
  const card = a.places.find((p) => sameSite(p.domain, s.domain));
  if (card) return { named: "yes", at: Math.max(0, positionOf(a, card.name)) };

  // 2. The full name, or a name from the school's own homepage, in the words of the answer.
  const names = [s.school, ...(s.aliases ?? [])];
  const text = words(a.text).join(" ");
  const others = schoolsIn(a, s.city);
  for (const n of names) {
    const full = nameWords(n);
    const { core, suffix } = split(full);
    if (full.length > 1 || full[0]?.length > 5) {
      const at = find(text, full);
      // "Trinity Christian" inside "Trinity Christian Academy" is judged below, with the whole name.
      if (at >= 0 && (suffix || !others.some((o) => o.length > n.length && nameWords(o).join(" ").includes(full.join(" "))))) {
        // A longer name that contains this one ("New Trinity Christian School") is another school unless ours also stands alone.
        const longer = others.filter((o) => nameWords(o).length > full.length && find(nameWords(o).join(" "), full) >= 0);
        const count = (w: string[]) => ` ${text} `.split(` ${w.join(" ")} `).length - 1;
        if (count(full) > longer.reduce((k, o) => k + count(nameWords(o)), 0)) {
          return conflict(a, s, n) ? { named: "unsure", at: -1, similar: n } : { named: "yes", at };
        }
      }
    }
    for (const o of others) {
      if (compareNames(n, o, s.city) === "yes") return conflict(a, s, o) ? { named: "unsure", at: -1, similar: o } : { named: "yes", at: Math.max(0, positionOf(a, o)) };
    }
    // Mentioned without its suffix mid-sentence: "Families also like Southside Christian."
    if (core.length > 1 && suffix && core.some((w) => !isGeneric(w, s.city)) && find(text, core) >= 0 && !others.some((o) => find(nameWords(o).join(" "), core) >= 0)) {
      return { named: "yes", at: find(text, core) };
    }
  }

  // 3. Only a similar name. The answer's own link or card can settle it.
  for (const n of names) for (const o of others) {
    if (compareNames(n, o, s.city) !== "unsure") continue;
    if (conflict(a, s, o)) continue; // its card points at another school's website
    return { named: "unsure", at: -1, similar: o };
  }
  // 4. A shortened name with no "School" or "Christian" on it, such as "Lakewood Park" in a table.
  for (const n of names) {
    const short = nameWords(n);
    while (short.length && (GENERIC.has(short[short.length - 1]) || SUFFIX.has(short[short.length - 1]))) short.pop();
    const telling = short.filter((x) => !isGeneric(x, s.city));
    if (!telling.length) continue;
    const alone = entries(a).some((e) => nameWords(e).join(" ") === short.join(" "));
    const at = find(text, short);
    const insideOther = others.some((o) => find(nameWords(o).join(" "), short) >= 0);
    if (alone || (telling.length > 1 && at >= 0 && !insideOther)) {
      return telling.length > 1 && !insideOther ? { named: "yes", at: Math.max(0, at) } : { named: "unsure", at: -1, similar: short.map((x) => x[0].toUpperCase() + x.slice(1)).join(" ") };
    }
  }
  // 5. The answer links to the school's site without a name we recognize. Don't call that missing.
  if (a.links.some((l) => sameSite(l.domain, s.domain))) return { named: "unsure", at: -1, similar: "a link to your website" };
  return { named: "no", at: -1 };
}

/** True when the card for this name shows a different school's website. */
function conflict(a: Answer, s: SchoolInput, name: string) {
  const p = a.places.find((x) => compareNames(x.name, name) === "yes");
  return !!p?.domain && !sameSite(p.domain, s.domain);
}
