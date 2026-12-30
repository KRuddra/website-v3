import { CHAT_SUGGESTIONS, promptFor } from "@/lib/claudeChat";
import { PHONE_SOCIALS } from "@/lib/phoneData";

/*
 * Replies for the four suggestion chips, answered in the browser with no request and no cost.
 * Every fact comes from data the repo already holds: lib/linkedinProfile.ts, lib/places.ts and
 * lib/data.ts (the projects page). Nothing here is new information about the owner.
 */

function contactHandle(label: string): string {
  const link = PHONE_SOCIALS.find((social) => social.label === label);
  return (link?.href ?? "").replace(/^mailto:/, "").replace(/^https?:\/\//, "");
}

const EMAIL = contactHandle("Email");
const LINKEDIN = contactHandle("LinkedIn");
const GITHUB = contactHandle("GitHub");

export const SCRIPTED_REPLIES: Readonly<Record<string, string>> = {
  building:
    "The newest project on Ruddra's site is LawRAG (Oct 2026), a retrieval-augmented generation system for querying statutes and regulations across US and Canadian jurisdictions, built with Python and FastAPI. From January to April 2027 he is a software engineering intern at Essos in New York.",
  experience:
    "Ruddra is a third-year Computer Science student at the University of Waterloo. From January to April 2027 he is a software engineering intern at Essos in New York. Before that he was a software development engineer intern at Amazon in Vancouver (May to Aug 2026), co-founded Atelier (Dec 2025 to Apr 2026, a Telora fellowship), and worked at BlueDot in Toronto as a software and data engineer (2025).",
  projects:
    "Ruddra's projects include LawRAG, a retrieval-augmented system for querying statutes and regulations; FATELESS Studios, a Hack the Valley winner that generates whole games with an MCP-powered AI pipeline; and BeyondSight, a Hack the North winner that helps deafblind people navigate and communicate. There are also IntroSpectacle, Symbiote and NextImage AI. They are all on the projects page and on his GitHub, " +
    GITHUB +
    ".",
  contact: `The quickest way to reach Ruddra is email at ${EMAIL}. He is also on LinkedIn (${LINKEDIN}) and GitHub (${GITHUB}).`,
};

export const FALLBACK_REPLY = `Sorry, I can't answer that right now. The four starter questions still work, or you can email Ruddra at ${EMAIL}.`;

/** Lower case, single spaces, no trailing punctuation: "How can I contact Ruddra??" equals the chip's prompt. */
function normalise(text: string): string {
  return text.trim().toLowerCase().replace(/\s+/g, " ").replace(/[\s.!?,;:]+$/, "");
}

/** The scripted reply for one of the four suggestion prompts, or null for any other text. */
export function scriptedReplyFor(text: string): string | null {
  const wanted = normalise(text);
  const match = CHAT_SUGGESTIONS.find((suggestion) => normalise(promptFor(suggestion.id) ?? "") === wanted);
  if (!match) return null;
  return SCRIPTED_REPLIES[match.id] ?? null;
}
