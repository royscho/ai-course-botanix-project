import { get_url } from "@agent-browser/eve/tools";
import { defineTool } from "eve/tools";

export default defineTool({ ...get_url, deferred: true });
