import { scroll } from "@agent-browser/eve/tools";
import { defineTool } from "eve/tools";

export default defineTool({ ...scroll, deferred: true });
