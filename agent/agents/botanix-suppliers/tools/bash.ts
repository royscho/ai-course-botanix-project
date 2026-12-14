import { defineTool } from "eve/tools";
import { bash } from "eve/tools/bash";

export default defineTool({ ...bash, deferred: true });
