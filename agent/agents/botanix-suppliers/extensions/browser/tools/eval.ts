import * as browserTools from "@agent-browser/eve/tools";
import { defineTool } from "eve/tools";

export default defineTool({ ...browserTools["eval"], deferred: true });
