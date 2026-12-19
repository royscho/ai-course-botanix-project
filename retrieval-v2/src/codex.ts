import { spawn, type ChildProcess } from "node:child_process";
import { createInterface } from "node:readline";
import { ProviderError, type Access } from "./provider.ts";

const startCodex = (): ChildProcess => spawn("codex", ["app-server", "--stdio"], { stdio: ["pipe", "pipe", "ignore"] });

/**
 * Uses the ChatGPT plan that the Codex program on this computer is signed in to. Codex keeps the login and renews it.
 * The token stays in memory. It is never printed or written to a file, and provider.ts sends it only to chatgpt.com.
 */
export function codexAccess(start: () => ChildProcess = startCodex, timeoutMs = 20_000): Access {
  let current: Promise<Record<string, string>> | null = null;
  let renewing = false;
  return (renew) => {
    if (!current || (renew && !renewing)) {
      renewing = renew;
      const asked = askCodex(start, renew, timeoutMs);
      current = asked;
      // A failed try is not kept, so the next question can ask again.
      asked.catch(() => { if (current === asked) current = null; }).finally(() => { renewing = false; });
    }
    return current;
  };
}

async function askCodex(start: () => ChildProcess, renew: boolean, timeoutMs: number): Promise<Record<string, string>> {
  const child = start();
  let timer: NodeJS.Timeout | undefined;
  try {
    const status = await new Promise<{ authMethod?: unknown; authToken?: unknown }>((resolve, reject) => {
      const fail = (kind: "not_configured" | "unavailable", message: string) => reject(new ProviderError(kind, message));
      timer = setTimeout(() => fail("unavailable", "Codex did not answer in time."), timeoutMs);
      child.once("error", (error: NodeJS.ErrnoException) => (error.code === "ENOENT" ? fail("not_configured", "RETRIEVAL_LOGIN=codex needs the Codex program. Install it, or use a key.") : fail("unavailable", "Codex could not be started.")));
      child.once("exit", () => fail("unavailable", "Codex stopped before it answered."));
      child.stdin!.on("error", () => {});
      const send = (message: object) => child.stdin!.write(`${JSON.stringify(message)}\n`);
      createInterface({ input: child.stdout! }).on("line", (line) => {
        let reply: any;
        try {
          reply = JSON.parse(line);
        } catch {
          return;
        }
        if (reply.error && (reply.id === 1 || reply.id === 2)) fail("unavailable", "Codex refused the request for its login.");
        else if (reply.id === 1) {
          send({ method: "initialized", params: {} });
          send({ id: 2, method: "getAuthStatus", params: { includeToken: true, refreshToken: renew } });
        } else if (reply.id === 2) resolve(reply.result ?? {});
      });
      send({ id: 1, method: "initialize", params: { clientInfo: { name: "graphrag-v2", title: null, version: "2.0.0" }, capabilities: null } });
    });
    if (status.authMethod !== "chatgpt" || typeof status.authToken !== "string") throw new ProviderError("auth", "Codex is not signed in with ChatGPT. Run: codex login");
    const account = accountOf(status.authToken);
    return { Authorization: `Bearer ${status.authToken}`, originator: "graphrag-v2", ...(account && { "ChatGPT-Account-Id": account }) };
  } finally {
    clearTimeout(timer);
    child.kill();
  }
}

/** The service wants to know which account of the login pays. The token itself says so. */
function accountOf(token: string): string | null {
  try {
    const claims = JSON.parse(Buffer.from(token.split(".")[1] ?? "", "base64url").toString());
    const account = claims["https://api.openai.com/auth"]?.chatgpt_account_id;
    return typeof account === "string" ? account : null;
  } catch {
    return null;
  }
}
