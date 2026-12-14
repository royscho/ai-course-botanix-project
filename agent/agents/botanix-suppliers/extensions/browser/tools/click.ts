import { click } from "@agent-browser/eve/tools";
import { defineTool } from "eve/tools";

export default defineTool({ ...click, deferred: true });
