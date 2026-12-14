import { select } from "@agent-browser/eve/tools";
import { defineTool } from "eve/tools";

export default defineTool({ ...select, deferred: true });
