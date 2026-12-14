import { defineAgent } from "eve";
import { mockModel } from "eve/evals";

const usage = { inputTokens: 100, outputTokens: 10 };
const noOffer = { status: "no_offer", totalUsd: null, suppliers: [], availableGrams: null };
const openSite = { name: "open_page", input: { url: "http://127.0.0.1:4173/" } };
const reply = (input: object) => ({ toolCalls: [{ name: "eve__reply", input }], usage });

// D1 correct, D3 the model breaks, D5 a correct guess without opening the site.
export default defineAgent({
  model: mockModel(({ lastUserMessage, toolResults }) => {
    const question = lastUserMessage ?? "";
    if (question.includes("calendula")) throw new Error("mock model is down");
    if (question.includes("sage")) return reply(noOffer);
    if (toolResults.length === 0) return { toolCalls: [openSite], usage };
    return reply({
      status: "ok",
      totalUsd: 23.85,
      suppliers: [
        { name: "Juniper & Row", grams: 1500 },
        { name: "Stone Mill Botanicals", grams: 500 },
      ],
      availableGrams: null,
    });
  }),
});
