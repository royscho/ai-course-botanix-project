import { wait_for_load } from "@agent-browser/eve/tools";
import { defineTool } from "eve/tools";

export default defineTool({ ...wait_for_load, deferred: true });
