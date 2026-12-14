import { close } from "@agent-browser/eve/tools";
import { defineTool } from "eve/tools";

export default defineTool({ ...close, deferred: true });
