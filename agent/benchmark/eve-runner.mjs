// Drives an Eve agent without the chat UI: `eve dev --agent <variant> --no-ui`
// serves the agent's HTTP API; each run is a new session whose NDJSON event
// stream gives the reply, token usage and tool-call trace.
import { spawn } from "node:child_process";
import { createWriteStream } from "node:fs";
import { createServer } from "node:net";
import { once } from "node:events";
import { performance } from "node:perf_hooks";
import { agentRoot, eveCli } from "../scripts/runtime.mjs";

const TRACE_VALUE_LIMIT = 2_000;

export async function freePort() {
  const server = createServer();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port } = server.address();
  server.close();
  return port;
}

/** Start `eve dev --no-ui` for one variant and wait until it is healthy. */
export async function startEveServer({ variant, env, logFile, startupTimeoutMs = 300_000 }) {
  const port = await freePort();
  const url = `http://127.0.0.1:${port}`;
  const child = spawn(
    process.execPath,
    [eveCli, "dev", "--agent", variant, "--no-ui", "--host", "127.0.0.1", "--port", String(port)],
    { cwd: agentRoot, env, stdio: ["ignore", "pipe", "pipe"] },
  );
  const log = createWriteStream(logFile, { flags: "a" });
  child.stdout.pipe(log);
  child.stderr.pipe(log);
  const stop = async () => {
    if (child.exitCode === null && child.signalCode === null) {
      child.kill("SIGINT");
      const timer = setTimeout(() => child.kill("SIGKILL"), 10_000);
      await once(child, "exit").catch(() => {});
      clearTimeout(timer);
    }
    log.end();
  };

  const deadline = Date.now() + startupTimeoutMs;
  while (Date.now() < deadline) {
    if (child.exitCode !== null || child.signalCode !== null) {
      await stop();
      throw new Error(`eve dev for ${variant} exited during startup; see ${logFile}`);
    }
    try {
      const response = await fetch(`${url}/eve/v1/health`, { signal: AbortSignal.timeout(1_000) });
      if (response.ok) return { url, stop };
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  await stop();
  throw new Error(`eve dev for ${variant} was not healthy within ${startupTimeoutMs / 1000}s; see ${logFile}`);
}

/** Model id, reasoning level and ChatGPT login state from GET /eve/v1/info. */
export async function readAgentInfo(url) {
  const info = await (await fetch(`${url}/eve/v1/info`)).json();
  return modelFromInfo(info);
}

export function modelFromInfo(info) {
  // The root agent's model object carries id, reasoning, routing and endpoint.
  const stack = [info];
  while (stack.length) {
    const value = stack.pop();
    if (!value || typeof value !== "object") continue;
    if (typeof value.id === "string" && "routing" in value) {
      return {
        model: value.id,
        reasoning: value.reasoning ?? null,
        endpointKind: value.endpoint?.kind ?? null,
        endpointState: value.endpoint?.state ?? null,
      };
    }
    stack.push(...Object.values(value));
  }
  return { model: null, reasoning: null, endpointKind: null, endpointState: null };
}

/** Folds session stream facts into what one benchmark run needs. */
export function createRunCollector() {
  const state = {
    usage: { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 },
    texts: new Map(),
    calls: new Map(),
    modelIds: new Set(),
    settled: undefined,
    paused: undefined,
  };
  return {
    state,
    addFact(fact) {
      const data = fact.data ?? {};
      switch (fact.type) {
        case "usage.recorded":
          for (const key of Object.keys(state.usage)) state.usage[key] += data.usage?.[key] ?? 0;
          break;
        case "model.started":
          if (data.modelId) state.modelIds.add(data.modelId);
          break;
        case "content.completed":
          if (data.kind === "text") {
            state.texts.set(data.partId, typeof data.value === "string" ? data.value : (data.fallbackText ?? ""));
          }
          break;
        case "call.requested":
          state.calls.set(data.callId, {
            name: data.capability?.name,
            kind: data.capability?.kind,
            input: clip(data.input),
          });
          break;
        case "call.settled": {
          const call = state.calls.get(data.callId);
          if (call) Object.assign(call, { outcome: data.outcome, output: clip(data.output ?? data.error) });
          break;
        }
        case "turn.paused":
          state.paused ??= data;
          break;
        case "turn.settled":
          state.settled ??= data;
          break;
      }
    },
    get done() {
      return state.settled !== undefined || state.paused !== undefined;
    },
    result() {
      const replyIds = state.settled?.reply ?? [];
      const answer = replyIds.map((id) => state.texts.get(id) ?? "").join("\n").trim();
      const { inputTokens, outputTokens, cacheReadTokens } = state.usage;
      return {
        outcome: state.paused ? "paused" : state.settled?.outcome,
        error: state.paused
          ? "turn paused awaiting an interaction (approval or prompt)"
          : state.settled?.error?.message,
        answer,
        inputTokens,
        outputTokens,
        cacheReadTokens,
        totalTokens: inputTokens + outputTokens,
        modelIds: [...state.modelIds],
        toolCalls: [...state.calls.values()],
      };
    },
  };
}

/** Send one question as a new session and wait for its first turn to settle. */
export async function runQuestion({ url, message, timeoutMs = 900_000 }) {
  const started = performance.now();
  const signal = AbortSignal.timeout(timeoutMs);
  const created = await fetch(`${url}/eve/v1/session`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ message }),
    signal,
  });
  if (!created.ok) throw new Error(`POST /eve/v1/session returned ${created.status}: ${await created.text()}`);
  const { sessionId } = await created.json();
  const collector = createRunCollector();
  let startIndex = 0;
  try {
    while (!collector.done) {
      const response = await fetch(`${url}/eve/v1/session/${sessionId}/stream?startIndex=${startIndex}`, { signal });
      if (!response.ok) throw new Error(`stream returned ${response.status}`);
      const { next, ended } = await readStream(response.body, collector, startIndex);
      startIndex = next;
      if (ended && !collector.done) throw new Error("session stream ended before the turn settled");
    }
  } catch (error) {
    if (signal.aborted) return { ...collector.result(), outcome: "timeout", error: `no answer within ${timeoutMs / 1000}s`, timeMs: performance.now() - started, sessionId };
    throw error;
  } finally {
    // Free the session's sandbox and browser; best effort.
    fetch(`${url}/eve/v1/session/${sessionId}/end`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }).catch(() => {});
  }
  return { ...collector.result(), timeMs: performance.now() - started, sessionId };
}

/** Read NDJSON lines into the collector until the turn settles or the lease ends. */
export async function readStream(body, collector, startIndex) {
  let next = startIndex;
  let buffer = "";
  const decoder = new TextDecoder();
  for await (const chunk of body) {
    buffer += decoder.decode(chunk, { stream: true });
    let newline;
    while ((newline = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, newline).trim();
      buffer = buffer.slice(newline + 1);
      if (!line) continue;
      const record = JSON.parse(line);
      if (record.$eve === "position") next = record.next;
      else if (record.$eve === "stream.ended") return { next, ended: true };
      else if (record.$eve === "stream.lease-ended") return { next, ended: false };
      else if (record.$eve) continue;
      else {
        next += 1;
        for (const fact of record.facts ?? []) collector.addFact(fact);
        if (collector.done) return { next, ended: false };
      }
    }
  }
  return { next, ended: true };
}

function clip(value) {
  if (value === undefined) return undefined;
  const text = typeof value === "string" ? value : JSON.stringify(value);
  return text.length > TRACE_VALUE_LIMIT ? `${text.slice(0, TRACE_VALUE_LIMIT)}…` : text;
}
