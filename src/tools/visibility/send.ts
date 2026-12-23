import type { Send } from "./ask";

/** DataForSEO with the API login. Returns the whole result, since the model name sits beside the items. */
export const sendWithLogin: Send = async (path, body) => {
  const { DATAFORSEO_LOGIN: login, DATAFORSEO_PASSWORD: password } = process.env;
  if (!login || !password) throw new Error("DATAFORSEO_LOGIN and DATAFORSEO_PASSWORD aren't set");
  const res = await fetch(`https://api.dataforseo.com${path}`, {
    method: "POST",
    headers: { Authorization: `Basic ${Buffer.from(`${login}:${password}`).toString("base64")}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(100_000),
  });
  const json: any = await res.json();
  const task = json.tasks?.[0];
  if (!res.ok || task?.status_code !== 20000) throw new Error(`DataForSEO: ${task?.status_message ?? json.status_message ?? res.status}`);
  return task.result?.[0];
};
