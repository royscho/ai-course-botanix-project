import { spawn } from "node:child_process";
import { once } from "node:events";
import { resolve } from "node:path";
import { agentRoot } from "./runtime.mjs";

export const siteUrl = "http://127.0.0.1:4173";

/** Starts the supplier site unless it is already running. Returns a function that stops what it started. */
export async function startSite() {
  if (await siteIsReady()) return async () => {};
  const child = spawn(
    process.execPath,
    [resolve(agentRoot, "supplier-site/server.mjs")],
    {
      cwd: agentRoot,
      stdio: ["ignore", "ignore", "inherit"],
    },
  );
  const killWithParent = () => child.kill();
  process.on("exit", killWithParent);
  await waitForSite(child);
  return async () => {
    process.off("exit", killWithParent);
    if (child.exitCode !== null || child.signalCode !== null) return;
    child.kill();
    await once(child, "exit");
  };
}

export async function siteIsReady() {
  try {
    const response = await fetch(siteUrl, {
      signal: AbortSignal.timeout(500),
    });
    return (
      response.ok && (await response.text()).includes('name="application-name" content="Botanical Supplier Hub"')
    );
  } catch {
    return false;
  }
}

async function waitForSite(child) {
  const deadline = Date.now() + 5_000;

  while (Date.now() < deadline) {
    if (await siteIsReady()) return;
    if (child.exitCode !== null || child.signalCode !== null) {
      throw new Error(
        `Supplier site could not start at ${siteUrl}; check that port 4173 is free.`,
      );
    }
    await new Promise((resolveDelay) => setTimeout(resolveDelay, 50));
  }

  child.kill();
  throw new Error(`Supplier site did not start at ${siteUrl}.`);
}
