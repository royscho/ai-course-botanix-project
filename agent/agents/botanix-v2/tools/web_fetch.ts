import { defineTool } from "eve/tools";
import { webFetch } from "eve/tools/web_fetch";

// Works, so kept, but deferred: out of every request, findable with eve__search.
export default defineTool({ ...webFetch, deferred: true });
