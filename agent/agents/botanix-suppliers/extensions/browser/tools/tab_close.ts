import { tab_close } from "@agent-browser/eve/tools";
import { defineTool } from "eve/tools";

export default defineTool({ ...tab_close, deferred: true });
