import { defineAgent } from "eve";
import { mockModel } from "eve/evals";

const usage = { inputTokens: 100, outputTokens: 10 };
const noOffer = { status: "no_offer", totalUsd: null, suppliers: [], availableGrams: null };
const openSite = { name: "open_page", input: { url: "http://127.0.0.1:4173/" } };
const reply = (input: object) => ({ toolCalls: [{ name: "eve__reply", input }], usage });

const deal = {
  status: "ok",
  totalUsd: 23.85,
  suppliers: [
    { name: "Juniper & Row", grams: 1500 },
    { name: "Stone Mill Botanicals", grams: 500 },
  ],
  availableGrams: null,
};

// D1 correct, D3 the model breaks, D5 a correct guess without opening the site.
// The second message asks for the form.
export default defineAgent({
  model: mockModel(({ userMessages, toolResults }) => {
    const question = userMessages[0] ?? "";
    const isForm = userMessages.length > 1;
    if (question.includes("calendula")) throw new Error("mock model is down");
    if (question.includes("sage")) return isForm ? reply(noOffer) : { text: "Nobody sells it.", usage };
    if (isForm) return reply(deal);
    if (toolResults.length === 0) return { toolCalls: [openSite], usage };
    return { text: "Juniper & Row 1.5 kg and Stone Mill Botanicals 500 g, $23.85.", usage };
  }),
});
