import assert from "node:assert/strict";
import { readdir } from "node:fs/promises";
import test from "node:test";
import { measurePrompt } from "../prompt-size.mjs";

const files = async (agent, folder) =>
  (await readdir(new URL(`../../agents/${agent}/${folder}/`, import.meta.url), { recursive: true }))
    .filter((path) => /\.(ts|md)$/.test(path))
    .sort();

test("the supplier agent sends only the tools of its job, and finds the rest with a search", { timeout: 120_000 }, async () => {
  const { tools } = await measurePrompt("botanix-suppliers");
  assert.deepEqual(tools, [
    "browser__open",
    "browser__read",
    "eve__search",
    "eve__skill",
    "eve__tool",
    "find_cheapest",
  ]);
});

test("no tool or skill of the original was dropped", async () => {
  for (const folder of ["tools", "skills"]) {
    const kept = new Set(await files("botanix-suppliers", folder));
    const missing = (await files("botanix", folder)).filter((path) => !kept.has(path));
    assert.deepEqual(missing, []);
  }
});

const search = (query) => ({ name: "eve__search", input: { query, limit: 50 } });

test("tools that are not sent can still be found and called", { timeout: 120_000 }, async () => {
  const wanted = ["browser__click", "web_fetch", "bash", "travel-search_flights", "read_table", "agent"];
  const { results } = await measurePrompt("botanix-suppliers", [
    ...wanted.map(search),
    { name: "eve__tool", input: { name: "read_table", input: { table: "plants", limit: 1 } } },
  ]);
  for (const [index, name] of wanted.entries()) {
    const found = results[index].output.results.map(({ tool }) => tool);
    assert.ok(found.includes(name), `${name} not found, only: ${found.join(", ")}`);
  }
  assert.match(JSON.stringify(results.at(-1).output), /plant_id,common_name/);
});
