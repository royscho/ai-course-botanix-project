import { type } from "@agent-browser/eve/tools";
import { defineTool } from "eve/tools";

export default defineTool({ ...type, deferred: true });
