import { screenshot } from "@agent-browser/eve/tools";
import { defineTool } from "eve/tools";

export default defineTool({ ...screenshot, deferred: true });
