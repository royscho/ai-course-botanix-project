import { tab_switch } from "@agent-browser/eve/tools";
import { defineTool } from "eve/tools";

export default defineTool({ ...tab_switch, deferred: true });
