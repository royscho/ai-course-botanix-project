import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import vm from "node:vm";
import { loadDataset } from "../src/emails.ts";
import { paths } from "../src/corpus.ts";
import { codeHash, folder, royQuestions, suites } from "./data.ts";
import { checkManifest } from "./freeze.ts";
import { Page } from "./page.ts";
import { table } from "./side-summary.ts";

// node eval/verify.ts    checks what is about to be published: pages, links, numbers, hidden secrets and the freeze of the questions

const root = folder(".");
const problems: string[] = [];
const notes: string[] = [];
const check = (name: string, found: string[]) => {
  console.log(`${found.length ? "FAIL" : "ok  "} ${name}`);
  for (const line of found.slice(0, 12)) console.log(`       ${line}`);
  if (found.length > 12) console.log(`       and ${found.length - 12} more`);
  problems.push(...found);
};

const pages = ["index.html", "benchmark.html", "graph.html", "investigation.html"];
const required = ["README.md", ".env.example", "run.mjs", "package-lock.json", "docs/QUICKSTART.he.md", "docs/ARCHITECTURE.md", "docs/RESULTS.md", "docs/RESULTS.he.md", "docs/EVALUATION.md", ...pages.map((p) => `reports/${p}`), "reports/measurements.js", "reports/evidence.js", "reports/common.js", "reports/reports.css", "reports/results.json", "reports/runs", "reports/offline/checks.json"];
check("all required files are there and not empty", required.filter((path) => !existsSync(join(root, path)) || (statSync(join(root, path)).isFile() && statSync(join(root, path)).size < 40)).map((path) => `${path} is missing or empty`));

/** Everything that would be delivered: what Git does not ignore, or all files except the usual ones when there is no Git. */
function delivered(): string[] {
  try {
    return [...new Set(execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard", "."], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).split("\0").filter((path) => path && existsSync(join(root, path))))].sort();
  } catch {
    return (readdirSync(root, { recursive: true }) as string[]).filter((path) => !/(^|[\\/])(node_modules|dist|\.cache)([\\/]|$)|(^|[\\/])\.env$|\.log$/.test(path) && statSync(join(root, path)).isFile()).sort();
  }
}
const files = delivered();
const read = (path: string) => readFileSync(join(root, path), "utf8");

// Links and ids written in the files.
const broken: string[] = [];
const checkTarget = (from: string, href: string) => {
  if (/^(https?:|mailto:|#|data:)/.test(href)) return;
  const path = href.split("#")[0]!;
  if (path && !existsSync(resolve(root, dirname(from), decodeURIComponent(path)))) broken.push(`${from}: ${href} does not exist`);
};
for (const file of files.filter((path) => path.endsWith(".html"))) {
  const html = read(file).replace(/<script>[\s\S]*?<\/script>/g, "");
  for (const [, href] of html.matchAll(/(?:href|src)="([^"]+)"/g)) checkTarget(file, href!);
  for (const [, src] of html.matchAll(/src="(https?:[^"]+)"/g)) broken.push(`${file} loads ${src}, so it does not work offline`);
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(([, id]) => id!);
  for (const id of new Set(ids.filter((id, i) => ids.indexOf(id) !== i))) broken.push(`${file}: the id ${id} is there twice`);
  for (const [, anchor] of html.matchAll(/href="#([^"]+)"/g)) if (!ids.includes(anchor!)) broken.push(`${file}: #${anchor} has no target`);
}
for (const file of files.filter((path) => path.endsWith(".md"))) for (const [, href] of read(file).matchAll(/\]\(([^)\s]+)\)/g)) checkTarget(file, href!);
check("links and assets in the files exist, and no id is used twice", broken);

// The data behind the pages.
const load = <T,>(file: string, name: string) => vm.runInNewContext(`${read(file)};${name}`) as T;
type Any = any;
const M = load<Any>("reports/measurements.js", "measurements");
const E = load<Any>("reports/evidence.js", "evidence");
const R = JSON.parse(read("reports/results.json")) as Any;
const data: string[] = [];
const twice = (list: string[], what: string) => { for (const id of new Set(list.filter((x, i) => list.indexOf(x) !== i))) data.push(`${what} ${id} is there twice`); };
const nodeIds = new Set<string>(E.graph.nodes.map((n: Any) => n.id));
twice(E.graph.nodes.map((n: Any) => n.id), "node");
twice(E.graph.edges.map((e: Any) => e.id), "link");
twice(M.rows.map((r: Any) => r.key), "answer");
for (const e of E.graph.edges) if (!nodeIds.has(e.from) || !nodeIds.has(e.to)) data.push(`link ${e.id} goes to a node that does not exist`);
for (const r of [...M.rows, ...M.scripted]) if (!E.answers[r.key]) data.push(`${r.key} has no details`);
for (const r of M.rows) if (r.data === "original") for (const id of [...r.cited, ...r.missing.flatMap((m: string) => m.split(" or "))]) if (!nodeIds.has(id)) data.push(`${r.key} names ${id}, which is not in the graph`);
const plainRows = M.rows.map(({ review: _, ...row }: Any) => row);
if (JSON.stringify(plainRows) !== JSON.stringify(R.rows) || JSON.stringify(M.summaries) !== JSON.stringify(R.summaries)) data.push("results.json and measurements.js are different");
let attempts = 0;
const runFolders = existsSync(folder("reports/runs")) ? readdirSync(folder("reports/runs")) : [];
for (const run of runFolders.filter((name) => existsSync(folder(`reports/runs/${name}/attempts.jsonl`)))) {
  const lines = read(`reports/runs/${run}/attempts.jsonl`).split("\n").filter(Boolean).map((line) => JSON.parse(line));
  attempts += lines.length;
  const shown = M.rows.filter((r: Any) => r.run === run).length;
  if (shown !== lines.length) data.push(`${run} has ${lines.length} recorded attempts, the pages show ${shown}`);
}
for (const s of M.summaries) {
  const rows = M.rows.filter((r: Any) => r.run === s.run && r.suite === s.suite);
  const scored = rows.filter((r: Any) => !r.outage);
  if (rows.length !== s.asked || scored.length !== s.scored || scored.filter((r: Any) => r.correct).length !== s.correct) data.push(`the totals of ${s.run} ${s.suite} do not fit its answers`);
}
check(`the data fits together (${M.rows.length} answers, ${attempts} recorded live attempts, ${nodeIds.size} nodes)`, data);

// The comparison with solution-roy: the document says what the stored answers say, about the code that is here.
// The first comparison was made with older code, so only its table is checked.
for (const side of ["reports/side-by-side", "reports/side-by-side-first"].filter((path) => existsSync(folder(path)))) {
  const parts = readdirSync(folder(side)).filter((name) => existsSync(folder(`${side}/${name}/answers.jsonl`))).sort();
  const differs: string[] = [];
  if (!read("docs/COMPARISON.md").includes(table(parts.map((name) => folder(`${side}/${name}`))))) differs.push("docs/COMPARISON.md does not have the table that the stored answers give (node eval/side-summary.ts --table)");
  if (side === "reports/side-by-side") for (const name of parts) if (JSON.parse(read(`${side}/${name}/run.json`)).v2_code !== codeHash()) differs.push(`${side}/${name} was measured with other code than the one in src/`);
  check(side === "reports/side-by-side" ? "the comparison with solution-roy shows the stored answers and was made with this code" : "the first comparison with solution-roy shows its stored answers", differs);
}

// Runs the scripts of the pages in a small stand-in for a browser and reads what they show.
const shown: string[] = [];
const headline = (suite: string) => M.summaries.find((s: Any) => s.run === M.about.headline && s.suite === suite);
for (const name of pages) {
  const page = new Page(read(`reports/${name}`), name);
  try {
    for (const src of page.scripts) page.run(read(`reports/${src}`));
    page.run(page.inline);
  } catch (error) {
    shown.push(`${name}: ${(error as Error).message}`);
    continue;
  }
  for (const href of page.links()) {
    const [file = "", hash = ""] = href.split("#");
    const target = decodeURIComponent(hash);
    if (file === "graph.html" ? target && !nodeIds.has(target) : file === "investigation.html" ? target && !E.answers[target] : false) shown.push(`${name}: the link ${href} has no target`);
    else if (file) checkTarget(`reports/${name}`, href);
    else if (target && !page.has(target)) shown.push(`${name}: the link ${href} has no target`);
  }
  const text = page.text();
  if (/undefined|NaN|\[object /.test(text)) shown.push(`${name} shows "${/.{0,40}(undefined|NaN|\[object ).{0,20}/.exec(text)![0]}"`);
  if (name === "index.html") {
    for (const suite of ["shared", "challenge"]) {
      const s = headline(suite);
      if (s && !page.text("stats").includes(`${s.correct}/${s.scored}`)) shown.push(`index.html does not show ${s.correct}/${s.scored} for ${suite}`);
    }
    if (M.side && !page.text("side-rows").includes(`${M.side.reread.v2.new.right}/${M.side.reread.v2.new.total}`)) shown.push("index.html does not show the comparison with solution-roy");
    if (!page.text("reading").includes(`${M.reading.read} of ${M.reading.messages} messages`)) shown.push("index.html does not show the coverage");
  }
  if (name === "benchmark.html" && !page.text("count").includes(`${M.cases.length} of ${M.cases.length}`)) shown.push("benchmark.html does not show every question");
  if (name === "graph.html" && !page.text("stats").includes(`${E.graph.nodes.length} nodes`)) shown.push("graph.html does not show the number of nodes");
}
check("the pages run without errors, show the numbers of the data and link to things that exist", [...shown, ...broken.splice(0)].filter((line) => !problems.includes(line)));

// What must not be published.
const secrets: string[] = [];
const values = Object.entries(process.env).filter(([name, value]) => /(KEY|TOKEN|SECRET|PASSWORD)$/i.test(name) && (value?.length ?? 0) >= 12);
const dataset = loadDataset(paths.emails);
const long = dataset.emails.filter(({ body }) => body.length > 160).map(({ id, body }) => [id, body.replace(/\s+/g, " ").trim()] as const);
for (const file of files) {
  if (/(^|\/)(node_modules|dist|\.env)(\/|$)/.test(file)) secrets.push(`${file} must not be delivered`);
  const text = read(file);
  if (/\bAIza[\w-]{30,}|\bAQ\.[\w-]{30,}|\bsk-[\w-]{20,}|\bgh[pousr]_\w{30,}|\bxox[bap]-|\beyJ[\w-]{20,}\.[\w-]{20,}|-----BEGIN [A-Z ]*PRIVATE KEY/.test(text)) secrets.push(`${file} looks like it has a key in it`);
  for (const [name, value] of values) if (text.includes(value!)) secrets.push(`${file} has the value of ${name} in it`);
  if (/(?<![\w.])\/(Users|home|private\/tmp|var\/folders)\/\w|[A-Z]:\\Users\\/.test(text)) secrets.push(`${file} has a path of this computer in it`);
  const addresses = [...new Set(text.match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g) ?? [])].filter((address) => file.startsWith("reports/") || file.startsWith("data/") || !/\.example$|@example\.(com|org)$/.test(address));
  if (addresses.length && file !== "package-lock.json") secrets.push(`${file} has ${addresses.length} email addresses in it`);
  if (/^(reports|data|docs|eval\/(historical|variants))\//.test(file)) {
    const flat = text.replace(/\\n/g, " ").replace(/\\"/g, '"').replace(/\s+/g, " ");
    for (const [id, body] of long) if (flat.includes(body)) secrets.push(`${file} has the full text of ${id} in it`);
  }
}
check(`no keys, addresses, local paths or full emails in ${files.length} files`, secrets);

// The agent must not know the questions, the answers or the names in the emails.
const leaks: string[] = [];
const names = new Set([...[...dataset.people.values()].flatMap(({ name, organization }) => [name.split(" ")[0]!, organization]), ...["Alder House", "Centella"]].filter((n) => n.length > 2));
for (const file of files.filter((path) => path.startsWith("src/"))) {
  const text = read(file);
  if (/from "\.\.\/(eval|tests|reports)/.test(text)) leaks.push(`${file} uses code or data of the evaluation`);
  if (file === "src/cli.ts") continue; // Its help text has one of the published example questions.
  for (const name of names) if (new RegExp(`(?<![A-Za-z])${name}(?![A-Za-z])`, "i").test(text)) leaks.push(`${file} has the name ${name} from the emails in it`);
  for (const { question } of [...royQuestions, ...suites.challenge!]) if (text.includes(question)) leaks.push(`${file} has a test question in it`);
}
check("src/ has no questions, answers or names of the evaluation in it", leaks);
check("the question sets are as they were frozen", checkManifest());

try {
  const changed = execFileSync("git", ["status", "--porcelain", "--", ":/", ":(exclude,top)retrieval-v2"], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).split("\n").filter(Boolean);
  check("nothing outside retrieval-v2/ was changed", changed);
} catch {
  notes.push("This copy has no Git, so changes outside retrieval-v2/ were not checked.");
}
for (const note of notes) console.log(`note ${note}`);
console.log(problems.length ? `\n${problems.length} problems.` : `\nAll checks passed. The pages are in ${relative(process.cwd(), folder("reports/index.html")) || "reports/index.html"}`);
process.exitCode = problems.length ? 1 : 0;
