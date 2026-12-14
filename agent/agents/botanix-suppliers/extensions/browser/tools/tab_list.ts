import { tab_list } from "@agent-browser/eve/tools";
import { defineTool } from "eve/tools";

export default defineTool({ ...tab_list, deferred: true });
