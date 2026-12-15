import { fileURLToPath } from "node:url";
import { chatgpt } from "eve/models/openai";
import { loadEmails } from "./emails.ts";
import { extractWithCache } from "./extract.ts";

// npm run extract -- MSG-065 [MSG-066 ...]   reads those emails
// npm run extract -- --all                   reads every email not saved yet
const ids = process.argv.slice(2);
const { emails } = await loadEmails();
const unknown = ids.filter((id) => id !== "--all" && !emails.some((email) => email.id === id));
if (ids.length === 0 || unknown.length > 0) {
  throw new Error(unknown.length ? `Unknown email: ${unknown.join(", ")}` : "Name the emails to read, or use --all.");
}
const chosen = ids.includes("--all") ? emails : emails.filter(({ id }) => ids.includes(id));
const folder = fileURLToPath(new URL("../extractions/", import.meta.url));
const model = chatgpt("gpt-6-luna-fast");

for (const email of chosen) {
  try {
    const { extraction, rejected, inputTokens, outputTokens, cached } = await extractWithCache({ email, emails, model, folder });
    const { organizations, facts, events } = extraction;
    console.log(
      `${email.id}: ${organizations.length} organizations, ${facts.length} facts, ${events.length} events, ${rejected.length} rejected, ` +
        (cached ? "saved earlier" : `${inputTokens} + ${outputTokens} tokens`),
    );
  } catch (error) {
    // The other emails still get read; this one is tried again on the next run.
    process.exitCode = 1;
    console.error(`${email.id}: failed, ${(error as Error).message}`);
  }
}
