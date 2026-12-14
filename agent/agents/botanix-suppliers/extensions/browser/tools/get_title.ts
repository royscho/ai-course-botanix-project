import { get_title } from "@agent-browser/eve/tools";
import { defineTool } from "eve/tools";

export default defineTool({ ...get_title, deferred: true });
