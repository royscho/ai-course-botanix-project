import { spawn } from "node:child_process";
import { once } from "node:events";

/** Stops a Mac from going to sleep when idle. Closing the lid still does. Returns a function that ends it. */
export async function keepAwake() {
  if (process.platform !== "darwin") return async () => {};
  // -w also ends it when this process dies.
  const child = spawn("caffeinate", ["-i", "-w", String(process.pid)], { stdio: "ignore" });
  await once(child, "spawn");
  return async () => {
    child.kill();
    await once(child, "exit");
  };
}
