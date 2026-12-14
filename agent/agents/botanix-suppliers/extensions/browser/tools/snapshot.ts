import { snapshot } from "@agent-browser/eve/tools";
import { defineTool } from "eve/tools";

export default defineTool({ ...snapshot, deferred: true });
