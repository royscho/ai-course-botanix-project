import { get_text } from "@agent-browser/eve/tools";
import { defineTool } from "eve/tools";

export default defineTool({ ...get_text, deferred: true });
