import { wait_ms } from "@agent-browser/eve/tools";
import { defineTool } from "eve/tools";

export default defineTool({ ...wait_ms, deferred: true });
