"use client";
import { useEffect, useRef, useState } from "react";

type First = { named: "yes" | "no" | "unsure"; question: string; others: string[] };
type S = { status: "asking" | "first" | "running" | "ready" | "failed" | "missing"; done?: number; first?: First | null; school?: string; unlocked?: boolean };

const SAVED = "ai-visibility-check"; // lets a reload pick up a check that is under way
const post = async (path: string, body: unknown) => {
  const r = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
  const j = await r?.json().catch(() => null);
  if (!r?.ok) throw new Error(j?.error ?? "We couldn't reach our server. Please check your connection and try again.");
  return j;
};
const fields = (e: React.FormEvent<HTMLFormElement>) => Object.fromEntries(new FormData(e.currentTarget).entries());

export default function Check({ accessKey }: { accessKey?: string }) {
  const [token, setToken] = useState<string | null>(null);
  const [s, setS] = useState<S | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const head = useRef<HTMLHeadingElement>(null);
  const stage = s?.status ?? "start";

  useEffect(() => { try { setToken(sessionStorage.getItem(SAVED)); } catch {} }, []);
  const waiting = !!token && (!s || stage === "asking" || stage === "running");
  useEffect(() => {
    if (!token || !waiting) return;
    let stop = false, timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      const r: S | null = await fetch(`/api/ai-check/status?token=${encodeURIComponent(token)}`).then((x) => (x.ok ? x.json() : null)).catch(() => null);
      if (stop) return;
      if (r?.status === "ready") { forget(); window.location.href = `/ai-visibility-report/${token}`; return; }
      if (r?.status === "missing") return reset();
      if (r) setS(r);
      if (!r || r.status === "asking" || r.status === "running") timer = setTimeout(tick, 2500);
    };
    tick();
    return () => { stop = true; clearTimeout(timer); };
  }, [token, waiting]);
  useEffect(() => { if (stage !== "start") { head.current?.focus({ preventScroll: true }); window.scrollTo({ top: 0 }); } }, [stage]);

  const forget = () => { try { sessionStorage.removeItem(SAVED); } catch {} };
  const reset = () => { forget(); setToken(null); setS(null); setErr(""); setBusy(false); };

  async function start(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = fields(e);
    setBusy(true); setErr("");
    try {
      const { token: t } = await post("/api/ai-check/start", { ...f, key: accessKey });
      try { sessionStorage.setItem(SAVED, t); } catch {}
      setS({ status: "asking", school: String(f.school) });
      setToken(t);
    } catch (x: any) { setErr(x.message); }
    setBusy(false);
  }
  async function unlock(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = fields(e);
    setBusy(true); setErr("");
    try { await post("/api/ai-check/unlock", { ...f, token, key: accessKey }); setS({ ...s!, status: "running", unlocked: true }); } catch (x: any) { setErr(x.message); }
    setBusy(false);
  }

  const brand = <div className="avr-brand"><img src="/img/banner61-mark.png" alt="" />BANNER61</div>;
  if (stage === "start") return (
    <div className="avr">
      <header className="avr-top"><div className="avr-w">{brand}
        <p className="avr-name">Free AI Visibility Report</p>
        <h1>Would AI recommend your school?</h1>
        <p>Parents now ask ChatGPT, Gemini and Perplexity where to send their kids. See if your school comes up.</p>
      </div></header>
      <main className="avr-w avr-body">
        <section><h2>What you'll find out</h2>
          <ul><li>How often each AI tool names your school when a parent asks</li><li>How often you make the first three</li><li>Which schools it names instead</li><li>Which websites it gets its answers from</li><li>What it says about you by name, so you can check that it's right</li><li>Three things to do next</li></ul>
          <p>We ask all three tools ten questions parents ask, from "best Christian schools" to tuition, class sizes and moving to town.</p></section>
        <form onSubmit={start}>
          <label>School website<input name="url" required placeholder="yourschool.org" inputMode="url" autoCapitalize="none" /></label>
          <label>School name<input name="school" required maxLength={90} /></label>
          <div className="avr-pair"><label>City<input name="city" required maxLength={50} /></label><label>State<input name="state" required maxLength={2} pattern="[A-Za-z]{2}" title="Two letters, such as GA" placeholder="GA" /></label></div>
          <label>Highest grade you offer<select name="highest" defaultValue="high"><option value="high">High school</option><option value="middle">Middle school (7th or 8th)</option><option value="elementary">Elementary (6th or below)</option></select></label>
          <input className="hp" name="company" tabIndex={-1} autoComplete="off" aria-hidden="true" />
          {err && <p className="avr-err" role="alert">{err}</p>}
          <button disabled={busy}>{busy ? "Starting" : "Check my school"}</button>
          <p className="avr-fine">Free. Your first answer takes about 30 seconds.</p>
        </form>
      </main>
    </div>
  );

  const first = s?.first, done = Math.min(s?.done ?? 0, 33);
  return (
    <div className="avr"><div className="avr-bar"><div className="avr-w">{brand}</div></div>
      <main className="avr-mid">
        {stage === "asking" && <><h1 ref={head} tabIndex={-1}>Asking ChatGPT your first question</h1><div className="avr-track avr-busy"><i /></div><p>This usually takes about 30 seconds.</p></>}
        {stage === "running" && <><h1 ref={head} tabIndex={-1}>Asking ChatGPT, Gemini and Perplexity the rest</h1><div className="avr-track"><i style={{ width: `${Math.max(3, (done / 33) * 100)}%` }} /></div><p aria-live="polite">{done} of 33 answers in</p><p>This usually takes two to three minutes. Your report opens here when it's done, and we'll email you the link.</p></>}
        {stage === "failed" && <><h1 ref={head} tabIndex={-1}>We couldn't finish this one</h1><p>The AI tools didn't send back enough answers. {s?.unlocked ? "We have your email, and we'll follow up." : "Please try again in a few minutes."} You can also write to <a href="mailto:jay@banner61.com">jay@banner61.com</a>.</p><button onClick={reset}>Start again</button></>}
        {stage === "first" && first && <>
          <h1 ref={head} tabIndex={-1}>{first.named === "yes" ? `ChatGPT named ${s!.school}.` : first.named === "no" ? `ChatGPT didn't name ${s!.school}.` : `ChatGPT named a school that sounds like ${s!.school}.`}</h1>
          <p>We asked: "{first.question}"</p>
          {first.others.length > 0 && <><h2>{first.named === "yes" ? "It also named" : "It named"}</h2><ul>{first.others.map((o) => <li key={o}>{o}</li>)}</ul></>}
          <p>That's one question to one AI tool. Next we'll ask ChatGPT, Gemini and Perplexity the rest, and build your report.</p>
          <form onSubmit={unlock}>
            <label>Your name<input name="name" required autoComplete="name" maxLength={80} /></label>
            <label>Work email<input name="email" type="email" required autoComplete="email" maxLength={120} /></label>
            <label>Your role (optional)<input name="role" autoComplete="organization-title" placeholder="Head of School" maxLength={80} /></label>
            {err && <p className="avr-err" role="alert">{err}</p>}
            <button disabled={busy}>{busy ? "Starting" : "Get my full report"}</button>
            <p className="avr-fine">We'll email your report link and a few follow-ups from Jay Tickle at Banner 61. Unsubscribe any time. We never sell your information.</p>
          </form></>}
      </main></div>
  );
}
