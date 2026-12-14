import { reload } from "@agent-browser/eve/tools";
import { defineTool } from "eve/tools";

export default defineTool({ ...reload, deferred: true });
