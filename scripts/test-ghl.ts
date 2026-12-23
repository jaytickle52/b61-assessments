import assert from "node:assert/strict";
import { pushLead } from "../src/delivery/ghl";
import { buildMarketingReport } from "../src/tools/marketing/definition";

// Checks what a report request sends to GHL. No network: fetch is replaced.
// GHL's upsert replaces a contact's tags, so tags must only go to the add-tags endpoint.

Object.assign(process.env, { GHL_API_KEY: "k", GHL_LOCATION_ID: "l", GHL_PIPELINE_ID: "p", GHL_PIPELINE_STAGE_ID: "s" });
const contact = { name: "Pat Example", email: "pat@oakmont.example", org: "Oakmont Christian School", websiteManager: "In house", schoolSize: "100-200" };
const report = buildMarketingReport({}, { name: contact.name, org: contact.org, email: contact.email, phone: "" });

async function run(tagStatus: number) {
  const calls: { path: string; body: any }[] = [];
  globalThis.fetch = (async (url: any, init: any) => {
    const path = new URL(String(url)).pathname;
    calls.push({ path, body: JSON.parse(init.body) });
    return new Response(JSON.stringify({ contact: { id: "contact1" } }), { status: path.endsWith("/tags") ? tagStatus : 200 });
  }) as typeof fetch;
  return { id: await pushLead(contact, report, "https://example.com/r"), calls };
}

const ok = await run(201);
assert.deepEqual(ok.calls.map((c) => c.path), ["/contacts/upsert", "/contacts/contact1/tags", "/opportunities/"]);
assert.equal("tags" in ok.calls[0].body, false, "the upsert must not send tags");
assert.deepEqual(ok.calls[1].body, { tags: ["lead-magnet:marketing-assessment", "website-manager:in-house", "school-size:100-200"] });

console.error = () => undefined;
const failed = await run(500);
assert.equal(failed.id, "contact1", "a tag failure keeps the contact");
assert.equal(failed.calls.length, 3, "a tag failure still opens the opportunity");
console.log("GHL checks passed");
