// node retrieval-v2/run.mjs    from the root of a fresh clone. Installs what is missing and runs everything.
// It never pushes, never changes files outside retrieval-v2/ and never asks a model unless RETRIEVAL_LIVE=1 and a key are set.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(fileURLToPath(import.meta.url));
const stop = (message) => {
  console.error(message);
  process.exit(1);
};

const [major, minor] = process.versions.node.split(".").map(Number);
if (major < 22 || (major === 22 && minor < 18)) stop(`This needs Node 22.18 or newer. You have ${process.version}. Get it from https://nodejs.org`);
if (!existsSync(join(root, "../retrieval/data/emails.json"))) stop("The emails are missing: retrieval/data/emails.json has to be next to retrieval-v2/. Clone the whole repository.");

const npm = (...args) => {
  const { status, error } = spawnSync("npm", args, { cwd: root, stdio: "inherit", shell: process.platform === "win32" });
  if (error) stop(`npm could not be started: ${error.message}`);
  return status ?? 1;
};

// Install only when the lockfile is new, so running it again is quick and also works offline.
const lock = createHash("sha256").update(readFileSync(join(root, "package-lock.json"))).digest("hex");
const stamp = join(root, "node_modules/.installed-from");
if (!existsSync(stamp) || readFileSync(stamp, "utf8") !== lock) {
  console.log("Installing the packages of package-lock.json ...");
  if (npm("ci", "--no-audit", "--no-fund") !== 0) stop("npm ci failed. Check the internet connection and run this again.");
  writeFileSync(stamp, lock);
}

const status = npm("run", "all", "--silent");
console.log(status === 0 ? "\nDone." : "\nSomething failed. The summary above says which step.");
process.exit(status);
