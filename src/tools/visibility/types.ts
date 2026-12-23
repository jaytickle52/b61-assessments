// AI visibility check: asks ChatGPT, Gemini and Perplexity the questions parents ask and counts
// how often a school is named. Everything here except fetching runs in Node and in a browser.

export type ToolId = "chatgpt" | "gemini" | "perplexity";
export const TOOLS: { id: ToolId; name: string }[] = [
  { id: "chatgpt", name: "ChatGPT" },
  { id: "gemini", name: "Gemini" },
  { id: "perplexity", name: "Perplexity" },
];

export interface SchoolInput {
  school: string;
  url: string;
  domain: string;
  city: string;
  state: string; // two letters
  highest: "elementary" | "middle" | "high"; // highest grade band the school serves
  aliases?: string[]; // other names found on the school's own homepage
}

export interface Question {
  id: string;
  short: string; // two- or three-word label for the grid
  text: string;
  branded?: boolean; // asks about the school by name, so it is never counted in the score
}

export interface Answer {
  q: string;
  tool: ToolId;
  ok: boolean;
  text: string; // answer as markdown, without images or link addresses
  links: { url: string; domain: string; title: string }[];
  places: { name: string; domain: string }[]; // map cards, ChatGPT only
  model?: string;
  at?: string;
  error?: string;
}

/** yes: named. no: not named. unsure: a school with a very similar name was, and we can't tell which. */
export type Named = "yes" | "no" | "unsure";

export interface Cell {
  tool: ToolId;
  named: Named | null; // null when the tool didn't answer
  place: number | null; // order in which the school appears among the schools named
  cited: boolean; // the answer links to the school's own website
  similar?: string; // the name behind an "unsure"
}

export interface VisibilityReport {
  tool: "ai-visibility";
  version: 2; // raised when the shape changes, so saved reports can be rebuilt from their answers
  school: string;
  url: string;
  city: string;
  state: string;
  date: string;
  total: number; // answers we got to the unbranded questions
  named: number;
  unsure: number;
  cited: number;
  avgPlace: number | null;
  topThree: number; // answers with the school among the first three schools listed
  first: number; // answers that list the school first
  byTool: { tool: ToolId; name: string; named: number; total: number; model?: string }[];
  rows: { id: string; short: string; text: string; cells: Cell[] }[];
  others: { name: string; count: number; first: number; you?: boolean }[];
  sites: { domain: string; count: number; url: string; kind?: string }[];
  said: { tool: ToolId; name: string; text: string | null }[];
  fixes: { title: string; detail: string; why: string; link?: { url: string; label: string } }[];
}
