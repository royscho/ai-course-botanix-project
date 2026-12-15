import { loadEmails } from "./emails.ts";
import { loadExtractions } from "./extract.ts";
import { uncoveredSentences } from "./gaps.ts";

// npm run gaps   lists the sentences that gave no fact or event, without a model
const sentences = uncoveredSentences(await loadEmails(), await loadExtractions());
for (const { email, text } of sentences) console.log(`${email}: ${text}`);
console.log(`\n${sentences.length} sentences are not in the graph. Check if one says something that matters.`);
