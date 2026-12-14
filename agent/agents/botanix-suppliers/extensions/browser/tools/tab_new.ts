import { tab_new } from "@agent-browser/eve/tools";
import { defineTool } from "eve/tools";

export default defineTool({ ...tab_new, deferred: true });
