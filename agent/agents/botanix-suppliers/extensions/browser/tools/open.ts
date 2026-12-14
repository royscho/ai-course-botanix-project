import { open } from "@agent-browser/eve/tools";
import { defineTool } from "eve/tools";

export default defineTool({ ...open, deferred: true });
