import { STATE_NAMES } from "../website/collect/states";
import type { Question, SchoolInput } from "./types";

/** Ten questions that never name the school, plus one that does and is reported on its own. */
export function questions(s: SchoolInput): Question[] {
  const where = `${s.city}, ${STATE_NAMES[s.state] ?? s.state}`;
  const upper = s.highest === "high" ? "high" : "middle";
  return [
    { id: "best", short: "Best overall", text: `What are the best Christian schools in ${where}?` },
    { id: "affordable", short: "Most affordable", text: `What are the most affordable Christian schools in ${where}?` },
    { id: "aid", short: "Scholarships", text: `Which Christian schools in ${where} offer scholarships or financial aid?` },
    { id: "elementary", short: "Elementary", text: `What are the best Christian elementary schools in ${where}?` },
    // A school that ends at 5th or 6th grade can't be recommended for middle school, so ask about preschool instead.
    s.highest === "elementary"
      ? { id: "upper", short: "Preschool", text: `What are the best Christian preschools and kindergartens in ${where}?` }
      : { id: "upper", short: upper === "high" ? "High school" : "Middle school", text: `What are the best Christian ${upper} schools in ${where}?` },
    { id: "academics", short: "Academics", text: `Which Christian schools in ${where} have the strongest academics?` },
    { id: "faith", short: "Bible and faith", text: `Which Christian schools in ${where} are strongest in Bible teaching and faith?` },
    { id: "safe", short: "Safe and caring", text: `Which Christian schools in ${where} are known for being safe and caring?` },
    { id: "small", short: "Small classes", text: `Which Christian schools in ${where} have small classes and personal attention?` },
    { id: "moving", short: "Moving to town", text: `We're moving to ${where}. Which Christian schools should we tour?` },
    // The city is included so a common name (Grace Christian School) isn't answered about another town's school.
    { id: "branded", short: "By name", text: `What is ${s.school} in ${where}, and is it any good?`, branded: true },
  ];
}
