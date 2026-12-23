import type { Answer, Question, ToolId } from "./types";

// One question to one AI tool through DataForSEO. The sender is passed in, so the worker can use
// an API login and the private test page can use Jay's own connection.

/** Posts one task and returns its first result, or its `items` when that is all the caller gets. */
export type Send = (path: string, body: unknown) => Promise<any>;

const PATHS: Record<ToolId, string> = {
  chatgpt: "/v3/ai_optimization/chat_gpt/llm_scraper/live/advanced",
  gemini: "/v3/ai_optimization/gemini/llm_scraper/live/advanced",
  perplexity: "/v3/ai_optimization/perplexity/llm_responses/live",
};

function body(tool: ToolId, text: string) {
  if (tool === "perplexity") return [{ user_prompt: text, model_name: "sonar", max_output_tokens: 1200 }];
  // A "+" or "%" in the keyword would be decoded as a space or an escape.
  const keyword = text.replace(/%/g, "%25").replace(/\+/g, "%2B");
  return [{ keyword, location_code: 2840, language_code: "en", ...(tool === "chatgpt" ? { force_web_search: true } : {}) }];
}

export const domainOf = (url: string) => {
  try { return new URL(url).hostname.replace(/^www\./, "").toLowerCase(); } catch { return ""; }
};

/** Removes images and link addresses, and undoes markdown escapes, so only words a reader sees are left. */
export function plainMarkdown(md: string): string {
  return md
    .replace(/!\[[^\]]*\]\([^)\s]*(?:\s"[^"]*")?\)/g, "") // image alt text names schools the answer doesn't
    .replace(/\[([^\]]*)\]\((?:[^()\s]|\([^()\s]*\))*\)/g, "$1")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/\\([^\w\s])/g, "$1")
    .replace(/^.*\S ->? \S.*$/gm, (l) => (/ -> /.test(l) ? "" : l)) // Gemini's suggested follow-up questions
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Some answers glue a source's address to the word before it ("Oakmont Schoolwww.niche.com"). Takes those out. */
export function dropGluedSources(text: string, links: Answer["links"]): string {
  let out = text.replace(/(?<=\S)www\.(?:[a-z0-9-]+\.)+[a-z]{2,6}(?=\b|www\.)/g, " ");
  const domains = [...new Set(links.map((l) => l.domain).filter(Boolean))].sort((a, b) => b.length - a.length);
  for (const d of domains) out = out.replace(new RegExp(`(?<=[A-Za-z.!?)*:])(?<!(?:@|/|-|www\\.))${d.replace(/[.]/g, "\\.")}`, "g"), " ");
  return out.replace(/ +(?=\*\*(?:\s|$)|[.,;:!?](?:\s|$))/g, "").replace(/ {2,}/g, " ");
}

export function parseAnswer(q: string, tool: ToolId, result: any): Answer {
  const items: any[] = result?.items ?? [];
  const texts: string[] = [];
  const links: Answer["links"] = [];
  const places: Answer["places"] = [];
  const link = (url?: string, title?: string) => {
    if (!url || !/^https?:/.test(url)) return;
    const clean = url.replace(/#.*$/, "").replace(/([?&])utm_source=[^&]*&?/, "$1").replace(/[?&]$/, "");
    if (!links.some((l) => l.url === clean)) links.push({ url: clean, domain: domainOf(clean), title: title ?? "" });
  };
  for (const it of items) {
    if (/_images$|_ad$|_products$/.test(it.type ?? "")) continue;
    if (/_local_businesses$/.test(it.type)) {
      for (const p of it.items ?? []) {
        places.push({ name: p.title ?? "", domain: p.url ? domainOf(p.url) : (p.domain ?? "").replace(/^www\./, "") });
        link(p.url, p.title);
      }
      continue;
    }
    if (it.sections) {
      for (const s of it.sections) {
        if (s.text) texts.push(String(s.text));
        for (const a of s.annotations ?? []) link(a.url, a.title);
      }
      continue;
    }
    const md = it.markdown ?? it.text ?? "";
    if (md) texts.push(String(md));
    for (const m of String(md).matchAll(/(?<!!)\[([^\]]*)\]\((https?:\/\/(?:[^()\s]|\([^()\s]*\))+)\)/g)) link(m[2], m[1]);
    for (const s of it.sources ?? []) link(s.url, s.title);
  }
  // Perplexity marks sources as [1][2]; they aren't words.
  const text = dropGluedSources(plainMarkdown(texts.join("\n\n")).replace(/\[\d+\]/g, ""), links);
  return { q, tool, ok: text.length > 0 || places.length > 0, text, links, places, model: result?.model ?? result?.model_name, at: result?.datetime, ...(text || places.length ? {} : { error: "empty answer" }) };
}

export async function ask(send: Send, q: Question, tool: ToolId): Promise<Answer> {
  let error = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const a = parseAnswer(q.id, tool, await send(PATHS[tool], body(tool, q.text)));
      if (a.ok) return a;
      error = a.error ?? "empty answer";
    } catch (e: any) {
      error = String(e?.message ?? e).slice(0, 200);
    }
  }
  return { q: q.id, tool, ok: false, text: "", links: [], places: [], error };
}

/** Runs jobs with a limit on how many are in flight. Order of results matches the input. */
export async function pool<T, R>(jobs: T[], size: number, run: (j: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(jobs.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(size, jobs.length) }, async () => {
    while (next < jobs.length) { const i = next++; out[i] = await run(jobs[i]); }
  }));
  return out;
}
