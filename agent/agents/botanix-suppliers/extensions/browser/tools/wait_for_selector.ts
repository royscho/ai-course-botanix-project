import { wait_for_selector } from "@agent-browser/eve/tools";
import { defineTool } from "eve/tools";

export default defineTool({ ...wait_for_selector, deferred: true });
