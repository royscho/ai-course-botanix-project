import { defineTool } from "eve/tools";
import { writeFile } from "eve/tools/write_file";

export default defineTool({ ...writeFile, deferred: true });
