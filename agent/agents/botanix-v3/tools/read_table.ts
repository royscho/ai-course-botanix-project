import { defineTool } from "eve/tools";
import { z } from "zod";
import plants from "../../../data/plants.csv?raw";
import plantings from "../../../data/plantings.csv?raw";
import harvests from "../../../data/harvests.csv?raw";

const tables = { plants, plantings, harvests };

export default defineTool({
  // Works, so kept, but deferred: Task 1 does not need farm records.
  deferred: true,
  description:
    "Read a page of farm records as CSV. plants(plant_id, common_name, botanical_name, days_to_harvest) lists expected growing times. plantings(planting_id, plant_id, planted_date, bed) lists batches in planting-date order. harvests(harvest_id, planting_id, harvested_date) lists completed harvests. Match plant_id across plants and plantings, and planting_id across plantings and harvests. Dates are YYYY-MM-DD.",
  inputSchema: z.object({
    table: z.enum(["plants", "plantings", "harvests"]),
    filters: z.array(z.object({ column: z.string(), value: z.string() }))
      .optional().describe("All filters must match exactly. Omit to read all records."),
    offset: z.number().int().nonnegative().default(0),
    limit: z.number().int().min(1).max(50).default(50),
  }),
  async execute({ table, filters = [], offset = 0, limit = 50 }) {
    const [header, ...rows] = tables[table].trimEnd().split(/\r?\n/);
    const columns = header.split(",");
    const checks = filters.map(({ column, value }) => {
      const index = columns.indexOf(column);
      if (index < 0) throw new Error(`Unknown column "${column}" in ${table}. Columns: ${header}.`);
      return { index, value };
    });
    // The generator writes plain comma-separated fields with no embedded commas.
    const matches = checks.length ? rows.filter(row => {
      const fields = row.split(",");
      return checks.every(({ index, value }) => fields[index] === value);
    }) : rows;
    const end = offset + limit;
    return {
      csv: [header, ...matches.slice(offset, end)].join("\n"),
      totalMatches: matches.length,
      nextOffset: end < matches.length ? end : null,
    };
  },
});
