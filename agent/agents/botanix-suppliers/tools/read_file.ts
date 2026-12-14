import { defineTool } from "eve/tools";
import { readFile } from "eve/tools/read_file";

export default defineTool({ ...readFile, deferred: true });
