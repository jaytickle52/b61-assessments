import type { Cell, VisibilityReport } from "../tools/visibility/types";

// The AI visibility report as HTML. Plain strings, so the site, an email attachment and the
// private test page all show the same thing. Every value is escaped: AI answers and web
// addresses are other people's text.

const esc = (x: unknown) => String(x ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const pct = (n: number, d: number) => (d ? `${Math.round((n / d) * 100)}%` : "n/a");
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const REPORT_CARD = "https://reportcard.banner61.com";

function cell(c: Cell) {
  if (c.named === null) return `<td class="v na"><span>No answer</span></td>`;
  if (c.named === "yes") return `<td class="v yes${c.place && c.place > 3 ? " low" : ""}"><b>Named</b>${c.place ? `<span>${ordinal(c.place)} on the list</span>` : ""}</td>`;
  if (c.named === "unsure") return `<td class="v maybe"><b>Not sure</b><span>${esc(/^a link/.test(c.similar ?? "") ? "Linked to your site" : `Said "${c.similar}"`)}</span></td>`;
  return `<td class="v no"><b>Not named</b>${c.cited ? "<span>Linked to your site</span>" : ""}</td>`;
}
const ordinal = (n: number) => `${n}${["th", "st", "nd", "rd"][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] ?? "th"}`;

function headline(r: VisibilityReport) {
  const share = r.total ? r.named / r.total : 0;
  if (!r.named) return r.unsure ? "AI tools may not know your school by name." : "AI tools didn't recommend your school.";
  if (share < 0.34) return "AI tools rarely recommend your school.";
  if (share < 0.67) return "AI tools recommend your school some of the time.";
  if (r.topThree < r.named / 2) return "AI tools know your school, but they usually list others first.";
  return "AI tools often put your school near the top.";
}

/** One next step: a call when we have a booking link, otherwise the Report Card. */
function next(callUrl?: string) {
  const [title, text, href, label] = callUrl && /^https:\/\//.test(callUrl)
    ? ["Want help with these steps?", "Bring this report to a call with Banner 61. We'll look at your website together and pick the first thing to fix.", callUrl, "Schedule a call"]
    : ["See what your website is telling them", "AI tools learn about you from your website first. Our free Website Report Card checks yours for the facts, speed and search basics they rely on.", REPORT_CARD, "Get my free Report Card"];
  return `<section class="aiv-next"><h2>${title}</h2>
  <p>${text}</p>
  <p><a class="aiv-btn" href="${esc(href)}" target="_blank" rel="noopener">${label}</a></p>
</section>`;
}

/** The report as a complete web page. */
export function visibilityPage(r: VisibilityReport, callUrl?: string): string {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><meta name="color-scheme" content="light">
<title>AI Visibility Report: ${esc(r.school)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@600;700&family=Figtree:wght@400;500;600;700&display=swap">
<style>body{margin:0;background:#F0F1EE}.aiv-brand{background:#101827;color:#F0F1EE;font-family:"Barlow Condensed","Arial Narrow",Arial,sans-serif;font-weight:700;font-size:22px;letter-spacing:.04em}.aiv-brand div{max-width:960px;margin:0 auto;padding:10px 20px;display:flex;align-items:center;gap:10px}.aiv-brand img{width:36px;height:30px}.aiv-brand span{margin-left:auto;font:400 15px Figtree,system-ui,sans-serif;letter-spacing:0}${VISIBILITY_CSS}</style></head>
<body><div class="aiv-brand"><div><img src="/img/banner61-mark.png" alt="">BANNER61<span>AI Visibility Report</span></div></div>${renderVisibility(r, callUrl)}</body></html>`;
}

export function renderVisibility(r: VisibilityReport, callUrl?: string): string {
  const date = new Date(`${r.date}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
  const max = Math.max(1, ...r.others.map((o) => o.count));
  const missing = 30 - r.total;
  return `<article class="aiv">
<header class="aiv-cover"><div class="aiv-in">
  <p class="aiv-kick">${esc(r.school)} · ${esc(r.city)}, ${esc(r.state)} · ${esc(date)}</p>
  <h1>${esc(headline(r))}</h1>
  <p class="aiv-lede"><strong>${r.named} of ${r.total}</strong> AI answers named ${esc(r.school)}. We asked ChatGPT, Gemini and Perplexity ten questions parents ask, without mentioning your school.</p>
  <dl class="aiv-stats">
    <div><dt>Named in the answer</dt><dd>${pct(r.named, r.total)}<small>${r.named} of ${r.total} answers</small></dd></div>
    <div><dt>In the first three schools</dt><dd>${pct(r.topThree, r.total)}<small>${r.topThree} of ${r.total} answers${r.first ? `, listed first in ${r.first}` : ""}</small></dd></div>
    <div><dt>Linked to your website</dt><dd>${pct(r.cited, r.total)}<small>${r.cited} of ${r.total} answers</small></dd></div>
      </dl>
</div></header>
<div class="aiv-in">
<section><h2>Question by question</h2>
  <p>Dark squares are where you made the first three. Lighter ones are where you were named further down.</p>
  ${r.unsure ? `<p>"Not sure" means the answer used a name very close to yours, and we couldn't confirm it was you. We don't count it either way. There ${r.unsure === 1 ? "was 1" : `were ${r.unsure}`}.</p>` : ""}
  <div class="aiv-scroll"><table class="aiv-grid"><thead><tr><th scope="col">What we asked</th>${r.byTool.map((t) => `<th scope="col">${esc(t.name)}<small>${t.named} of ${t.total}</small></th>`).join("")}</tr></thead>
  <tbody>${r.rows.map((q) => `<tr><th scope="row"><b>${esc(q.short)}</b><span>${esc(q.text)}</span></th>${q.cells.map(cell).join("")}</tr>`).join("")}</tbody></table></div>
</section>
<section><h2>Who gets recommended</h2>
  <p>The schools AI tools named most often in these ${r.total} answers, and how many times each was listed first.</p>
  <ol class="aiv-bars">${r.others.map((o) => `<li${o.you ? ' class="you"' : ""}><span class="n">${esc(o.name)}${o.you ? " (you)" : ""}</span><span class="b"><i style="width:${Math.round((o.count / max) * 100)}%"></i></span><span class="c">${o.count}<small>${o.first ? `first in ${o.first}` : "never first"}</small></span></li>`).join("")}</ol>
</section>
<section><h2>Where the answers came from</h2>
  <p>Websites the AI tools linked to most, not counting yours. You can correct your listing on a directory. When it's another school's website, that school's own pages are answering parents' questions.</p>
  <ul class="aiv-sites">${r.sites.map((x) => `<li>${/^https?:\/\//.test(x.url) ? `<a href="${esc(x.url)}" target="_blank" rel="noopener nofollow">${esc(x.domain)}</a>` : esc(x.domain)}${x.kind ? `<small>${esc(x.kind)}</small>` : ""}<span>${plural(x.count, "answer")}</span></li>`).join("") || "<li>None of the answers linked to a website.</li>"}</ul>
</section>
<section><h2>What they say when asked about you</h2>
  <p>We also asked each tool about ${esc(r.school)} by name. This doesn't count in your score. Read it closely: is it right?</p>
  <div class="aiv-said">${r.said.map((x) => `<blockquote><h3>${esc(x.name)}</h3><p>${x.text ? esc(x.text) : "This tool didn't answer."}</p></blockquote>`).join("")}</div>
</section>
<section><h2>Three things to do next</h2>
  <p>These come from the questions where you did worst. We haven't checked your website for them, so if something is already there, make sure it's easy to find.</p>
  <ol class="aiv-fixes">${r.fixes.map((f) => `<li><h3>${esc(f.title)}</h3><p>${esc(f.detail)}</p><p class="why">${esc(f.why)}</p>${f.link && /^https:/.test(f.link.url) ? `<p class="why"><a href="${esc(f.link.url)}" target="_blank" rel="noopener nofollow">${esc(f.link.label)}</a></p>` : ""}</li>`).join("")}</ol>
  <p class="aiv-fine">No one can guarantee that an AI tool will name your school. These steps give it better facts to work with.</p>
</section>
${next(callUrl)}
<footer class="aiv-fine"><p>How we did this: each question was asked once per tool on ${esc(date)}, from the United States and with no personal history${r.byTool.some((t) => t.model) ? ` (${r.byTool.filter((t) => t.model).map((t) => esc(`${t.name}: ${t.model}`)).join(", ")})` : ""}. AI answers change from day to day and person to person, so treat this as a snapshot.${missing > 0 ? ` ${plural(missing, "answer")} didn't come back and ${missing === 1 ? "isn't" : "aren't"} counted.` : ""}</p><p>Prepared by Banner 61.</p></footer>
</div></article>`;
}

export const VISIBILITY_CSS = `
.aiv{--slate:#3F3B4C;--paper:#F0F1EE;--card:#fff;--ink:#101827;--mute:#5A5867;--line:#D9DAD5;--red:#EE5758;--redink:#B23A3C;background:var(--paper);color:var(--ink);font:16px/1.6 Figtree,system-ui,sans-serif}
.aiv *{box-sizing:border-box}
.aiv-in{max-width:960px;margin:0 auto;padding:0 20px}
.aiv h1,.aiv h2{font-family:"Barlow Condensed","Arial Narrow",Arial,sans-serif;font-weight:700;line-height:1.05;margin:0;text-wrap:balance}
.aiv h1{font-size:clamp(38px,7vw,68px);max-width:19ch;margin:14px 0 18px}
.aiv h2{font-size:36px;margin-bottom:8px}
.aiv h3{font-size:17px;line-height:1.35;margin:0 0 4px}
.aiv p{margin:0 0 12px;max-width:66ch}
.aiv section{padding:44px 0 0}
.aiv-cover{background:var(--slate);color:#F0F1EE;padding:44px 0 40px}
.aiv-kick{color:#C9C6D3;font-size:15px}
.aiv-lede{font-size:19px}
.aiv-stats{display:grid;grid-template-columns:repeat(3,1fr);gap:20px;margin:30px 0 0;border-top:1px solid #6A6578;padding-top:22px}
.aiv-stats dt{font-size:14px;color:#C9C6D3}
.aiv-stats dd{margin:2px 0 0;font:700 46px/1.1 "Barlow Condensed","Arial Narrow",Arial,sans-serif}
.aiv-stats small{display:block;font:400 14px/1.4 Figtree,system-ui,sans-serif;color:#C9C6D3}
.aiv-scroll{overflow-x:auto;margin-top:16px}
.aiv-grid{width:100%;border-collapse:separate;border-spacing:0 4px}
.aiv-grid thead th{font-size:14px;text-align:left;padding:0 10px 6px;vertical-align:bottom}
.aiv-grid thead small{display:block;font-weight:400;color:var(--mute)}
.aiv-grid tbody th{text-align:left;font-weight:400;background:var(--card);padding:10px 14px;width:46%}
.aiv-grid tbody th span{display:block;font-size:14px;color:var(--mute);line-height:1.4}
.aiv-grid .v{padding:10px;vertical-align:top;font-size:15px;line-height:1.35;border-left:4px solid var(--paper);background:var(--card)}
.aiv-grid .v span{display:block;font-size:13px}
.aiv-grid .yes{background:var(--slate);color:#fff}
.aiv-grid .low{background:#C9C6D3;color:var(--ink)}
.aiv-grid .no b{font-weight:500;color:var(--redink)}
.aiv-grid .maybe{background:var(--card);color:var(--mute)}
.aiv-grid .maybe b{font-weight:600}
.aiv-grid .na{color:var(--mute)}
.aiv ol,.aiv ul{list-style:none;padding:0;margin:14px 0 0}
.aiv-bars li{display:grid;grid-template-columns:minmax(0,17em) 1fr 7em;gap:12px;align-items:center;padding:5px 0}
.aiv-bars .b{height:16px}
.aiv-bars i{display:block;height:100%;background:var(--slate);min-width:2px}
.aiv-bars .you .n{font-weight:700}
.aiv-bars .you i{background:var(--red)}
.aiv-bars .c{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap;font-weight:600}
.aiv-bars small{font-weight:400;font-size:13px;color:var(--mute);margin-left:8px}
.aiv-sites li{display:flex;justify-content:space-between;gap:16px;padding:9px 0;border-bottom:1px solid var(--line);overflow-wrap:anywhere}
.aiv-sites small{flex:1;color:var(--mute);font-size:14px;overflow-wrap:normal}
.aiv-sites span{color:var(--mute);white-space:nowrap}
.aiv a{color:var(--redink)}
.aiv-said{display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:12px;margin-top:16px}
.aiv-said blockquote{margin:0;background:var(--card);padding:18px}
.aiv-said p{margin:0;font-size:15px}
.aiv-fixes{counter-reset:f}
.aiv-fixes li{counter-increment:f;display:grid;grid-template-columns:44px 1fr;padding:16px 0;border-top:1px solid var(--line)}
.aiv-fixes li>*{grid-column:2}
.aiv-fixes li::before{content:counter(f);grid-row:1/5;font:700 38px/1 "Barlow Condensed","Arial Narrow",Arial,sans-serif;color:var(--redink)}
.aiv-fixes p{margin:0}
.aiv-fixes .why{color:var(--mute);font-size:15px;margin-top:4px}
.aiv .aiv-fine{font-size:14px;color:var(--mute)}
.aiv footer{padding:36px 0 48px}
.aiv .aiv-next{background:var(--card);padding:28px;margin-top:44px}
.aiv-btn{display:inline-block;background:var(--redink);color:#fff!important;font-weight:700;text-decoration:none;padding:13px 20px;border-radius:6px}
.aiv :focus-visible{outline:3px solid var(--red);outline-offset:2px}
@media(max-width:640px){
.aiv-stats{grid-template-columns:1fr;gap:12px}.aiv-stats>div{display:grid;grid-template-columns:1fr auto;align-items:center;gap:12px}.aiv-stats dd{text-align:right;font-size:36px}
.aiv-grid,.aiv-grid tbody,.aiv-grid tr{display:block}.aiv-grid thead{display:none}
.aiv-grid tr{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));margin-bottom:10px;background:var(--card)}
.aiv-grid tbody th{grid-column:1/-1;width:auto}
.aiv-grid .v{border-left:0;border-top:3px solid var(--paper);padding:8px;font-size:14px;overflow-wrap:anywhere}
.aiv-grid .v::before{display:block;font-size:12px}.aiv-grid .v:nth-child(2)::before{content:"ChatGPT"}.aiv-grid .v:nth-child(3)::before{content:"Gemini"}.aiv-grid .v:nth-child(4)::before{content:"Perplexity"}
.aiv-sites li{display:grid;grid-template-columns:1fr auto;gap:0 12px}.aiv-sites small{grid-column:1;grid-row:2}
.aiv-bars li{grid-template-columns:1fr auto}.aiv-bars .b{grid-column:1/-1;grid-row:2}
}
@media print{.aiv-next,.aiv-btn{display:none}.aiv tr,.aiv li,.aiv blockquote{break-inside:avoid}.aiv *{print-color-adjust:exact;-webkit-print-color-adjust:exact}}
`;
