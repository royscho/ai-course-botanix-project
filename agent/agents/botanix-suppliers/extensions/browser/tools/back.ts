import { back } from "@agent-browser/eve/tools";
import { defineTool } from "eve/tools";

export default defineTool({ ...back, deferred: true });
