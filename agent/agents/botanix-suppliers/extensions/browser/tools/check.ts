import { check } from "@agent-browser/eve/tools";
import { defineTool } from "eve/tools";

export default defineTool({ ...check, deferred: true });
