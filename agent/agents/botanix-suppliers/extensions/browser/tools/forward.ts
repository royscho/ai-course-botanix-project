import { forward } from "@agent-browser/eve/tools";
import { defineTool } from "eve/tools";

export default defineTool({ ...forward, deferred: true });
