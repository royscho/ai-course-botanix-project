import { wait_for_text } from "@agent-browser/eve/tools";
import { defineTool } from "eve/tools";

export default defineTool({ ...wait_for_text, deferred: true });
