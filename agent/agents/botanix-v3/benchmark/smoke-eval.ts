// Cheap check that the model login and usage capture work: node agents/botanix-v3/benchmark/bench.mjs --tag smoke
import { defineEval } from "eve/evals";

export default defineEval({
  tags: ["smoke"],
  async test(t) {
    const turn = await t.send("hi");
    t.succeeded();
    const types = new Map<string, number>();
    for (const e of (turn.events ?? []) as readonly { type: string; data?: unknown }[]) {
      types.set(e.type, (types.get(e.type) ?? 0) + 1);
      if (e.type === "usage.recorded") t.log(`usage ${JSON.stringify(e.data)}`);
    }
    t.log(`events ${JSON.stringify([...types])}`);
  },
});
