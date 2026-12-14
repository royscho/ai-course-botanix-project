import { press } from "@agent-browser/eve/tools";
import { defineTool } from "eve/tools";

export default defineTool({ ...press, deferred: true });
