import { execFile, spawn } from "node:child_process";
import { once } from "node:events";
import { promisify } from "node:util";
import {
  agentRoot,
  eveCli,
  checkDependencies,
  checkLoginPrerequisites,
  checkRuntime,
  reportFailure,
} from "./runtime.mjs";
import { checkBrowser } from "./browser-check.mjs";
import { siteUrl, startSite } from "./supplier-site.mjs";
import { loadLocalEnvironment } from "../local-settings.mjs";
import { readModelConfig, printModelGuidance } from "../model-config.mjs";

let stopSite;
let eveProcess;

process.on("exit", () => {
  eveProcess?.kill();
});
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    if (eveProcess) eveProcess.kill(signal);
    else process.exit(signal === "SIGINT" ? 130 : 143);
  });
}

await reportFailure(async () => {
  await checkRuntime();
  await checkDependencies();
  await loadLocalEnvironment();
  const modelConfig = readModelConfig();
  // Keep Eve's selected provider consistent with this launcher's checks.
  process.env.PROJECT_PROVIDER = modelConfig.provider;
  await checkLoginPrerequisites(modelConfig.provider);
  const browserEnvironment = await checkBrowser();
  printModelGuidance(modelConfig);

  try {
    stopSite = await startSite();
    console.log(`Supplier site ready at ${siteUrl}`);
    await openSite();

    eveProcess = spawn(
      process.execPath,
      [
        eveCli,
        "dev",
        "--agent",
        "botanix",
        "--assistant-response-stats",
        "tokens",
        ...process.argv.slice(2),
      ],
      { cwd: agentRoot, stdio: "inherit", env: browserEnvironment },
    );

    const [exitCode, signal] = await once(eveProcess, "exit");
    process.exitCode = exitCode ?? (signal === "SIGINT" ? 130 : 1);
  } finally {
    await stopSite?.();
  }
});

async function openSite() {
  const command =
    process.platform === "darwin"
      ? "open"
      : process.platform === "win32"
        ? "cmd.exe"
        : "xdg-open";
  const args =
    process.platform === "win32" ? ["/c", "start", "", siteUrl] : [siteUrl];
  try {
    await promisify(execFile)(command, args, { timeout: 5_000 });
  } catch {
    console.warn(`Open ${siteUrl} in your browser.`);
  }
}
