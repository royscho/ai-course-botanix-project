import { fill } from "@agent-browser/eve/tools";
import { defineTool } from "eve/tools";

export default defineTool({ ...fill, deferred: true });
