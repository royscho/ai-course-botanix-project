import { defineHook } from "eve/hooks";
import { activeTurn, runs } from "eve/events";

// agent-rules §3: the loop ends when the model answers or at a maximum number of steps.
// A step is one model call in the current turn. Default 4: the most any correct run
// needed was 3 (benchmark/DECISIONS.md). AGENT_MAX_STEPS overrides it.
const MAX_STEPS = Number(process.env.AGENT_MAX_STEPS ?? 4);

export default defineHook({
  events: {
    async "model.requested"(_event, ctx) {
      const turn = activeTurn(ctx.view);
      if (!turn) return;
      const steps = runs(ctx.view, { turnId: turn.turnId }).length;
      if (steps > MAX_STEPS) ctx.cancel(`Step limit reached (${MAX_STEPS} model calls).`);
    },
  },
});
