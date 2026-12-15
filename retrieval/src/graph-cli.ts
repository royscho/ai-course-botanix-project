import { loadEmails } from "./emails.ts";
import { loadExtractions } from "./extract.ts";
import { buildGraph, saveGraph } from "./graph.ts";

// npm run graph   builds graph.json from the emails and the saved extractions, without a model
const graph = buildGraph(await loadEmails(), await loadExtractions());
await saveGraph(graph, new URL("../graph.json", import.meta.url));
const count = (values: string[]) =>
  [...new Set(values)].map((value) => `${value} ${values.filter((other) => other === value).length}`).join(", ");
console.log(`${graph.nodes.length} things: ${count(graph.nodes.map(({ kind }) => kind))}`);
console.log(`${graph.relations.length} connections: ${count(graph.relations.map(({ type }) => type))}`);
const unsure = graph.nodes.filter(({ unsure }) => unsure).map(({ id }) => id);
console.log(`Unsure names: ${unsure.join(", ") || "none"}`);
