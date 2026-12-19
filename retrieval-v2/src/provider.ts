import { setTimeout as sleep } from "node:timers/promises";

export type ToolCall = { id: string; type: "function"; function: { name: string; arguments: string }; [extra: string]: unknown };
export type Message =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content?: string | null; tool_calls?: ToolCall[]; [extra: string]: unknown }
  | { role: "tool"; tool_call_id: string; content: string };
export type ToolSpec = { name: string; description: string; parameters: object };
export type Usage = { input: number; cached: number; output: number; reasoning: number };
export type Request = {
  messages: Message[];
  tools?: ToolSpec[];
  toolChoice?: "auto" | "required" | { name: string };
  jsonSchema?: { name: string; schema: object };
  /** Let the model think first, as much as RETRIEVAL_REASONING says. */
  reasoning?: boolean;
  signal?: AbortSignal;
};
/** `ms` is the time of the answered request alone, without waiting for a free slot or failed attempts. */
export type Completion = { message: Extract<Message, { role: "assistant" }>; usage: Usage; retries: number; ms: number };
export type ChatProvider = { model: string; mode: "live" | "scripted" | "replay"; complete(request: Request): Promise<Completion> };

export type FailureKind = "not_configured" | "auth" | "quota" | "daily_quota" | "timeout" | "unavailable" | "malformed" | "budget";
/** The model could not be used. This is always reported as an error and never as "the emails do not say". */
export class ProviderError extends Error {
  kind: FailureKind;
  constructor(kind: FailureKind, message: string) {
    super(message);
    this.kind = kind;
  }
}

export type ModelConfig = { provider: string; baseUrl: string; apiKey: string; model: string; reasoning: string | null; requestsPerMinute: number; maxRequests: number; timeoutMs: number };

const presets = [
  { provider: "gemini", key: "GEMINI_API_KEY", baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai", model: "gemini-3.5-flash-lite", reasoning: "medium" },
  { provider: "openai", key: "OPENAI_API_KEY", baseUrl: "https://api.openai.com/v1", model: "", reasoning: null },
] as const;

/** Reads the model settings. RETRIEVAL_* wins over a key that is already in the environment. */
export function readModelConfig(env: NodeJS.ProcessEnv = process.env): ModelConfig | null {
  const text = (name: string) => env[name]?.trim() || null;
  const preset = presets.find(({ key }) => text(key));
  const baseUrl = text("RETRIEVAL_BASE_URL") ?? (text("RETRIEVAL_API_KEY") ? null : preset?.baseUrl) ?? null;
  const model = text("RETRIEVAL_MODEL") ?? (text("RETRIEVAL_BASE_URL") ? null : preset?.model) ?? null;
  if (!baseUrl || !model) return null;
  const url = new URL(baseUrl);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.protocol !== "https:" && !local) throw new ProviderError("not_configured", "RETRIEVAL_BASE_URL must use https unless it is on this computer.");
  // A key found for one service is never sent to another address.
  const apiKey = text("RETRIEVAL_API_KEY") ?? (preset && baseUrl === preset.baseUrl ? text(preset.key) : null) ?? "";
  if (!apiKey && !local) return null;
  const number = (name: string, fallback: number) => {
    const value = Number(text(name) ?? fallback);
    if (!Number.isFinite(value) || value <= 0) throw new ProviderError("not_configured", `${name} must be a positive number.`);
    return value;
  };
  return {
    provider: text("RETRIEVAL_API_KEY") || text("RETRIEVAL_BASE_URL") ? url.hostname : preset!.provider,
    baseUrl: baseUrl.replace(/\/+$/, ""), apiKey, model,
    reasoning: text("RETRIEVAL_REASONING") ?? (preset && baseUrl === preset.baseUrl ? preset.reasoning : null),
    requestsPerMinute: number("RETRIEVAL_RPM", 12),
    maxRequests: number("RETRIEVAL_MAX_REQUESTS", 500),
    timeoutMs: number("RETRIEVAL_TIMEOUT_MS", 60_000),
  };
}

/** Unattended commands only use the model when the user switched it on. Asking a question is already a request to use it. */
export const liveAuthorized = (env: NodeJS.ProcessEnv = process.env) => /^(1|true|yes)$/i.test(env.RETRIEVAL_LIVE?.trim() ?? "");

const emptyUsage = (): Usage => ({ input: 0, cached: 0, output: 0, reasoning: 0 });
export const addUsage = (a: Usage, b: Usage): Usage => ({ input: a.input + b.input, cached: a.cached + b.cached, output: a.output + b.output, reasoning: a.reasoning + b.reasoning });
export { emptyUsage };

type Options = { fetch?: typeof fetch; wait?: (ms: number) => Promise<unknown>; maxRetries?: number };

/** Any service with an OpenAI-compatible chat API: Gemini, OpenAI, Azure, Ollama, LM Studio and others. */
export function openAiCompatible(config: ModelConfig, { fetch: send = fetch, wait = sleep, maxRetries = 4 }: Options = {}): ChatProvider {
  let nextSlot = 0;
  let requests = 0;
  const pace = async () => {
    const now = Date.now();
    const at = Math.max(now, nextSlot);
    nextSlot = at + 60_000 / config.requestsPerMinute;
    if (at > now) await wait(at - now);
  };

  async function attempt(body: string, signal?: AbortSignal) {
    if (++requests > config.maxRequests) throw new ProviderError("budget", `The limit of ${config.maxRequests} requests was reached (RETRIEVAL_MAX_REQUESTS).`);
    await pace();
    const started = performance.now();
    const timeout = AbortSignal.timeout(config.timeoutMs);
    let response: Response;
    try {
      response = await send(`${config.baseUrl}/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(config.apiKey && { Authorization: `Bearer ${config.apiKey}` }) },
        body, signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      });
      const text = await response.text();
      return { response, text, ms: Math.round(performance.now() - started) };
    } catch (error) {
      if (timeout.aborted || signal?.aborted) throw new ProviderError("timeout", "The model did not answer in time.");
      throw new ProviderError("unavailable", `The model could not be reached: ${(error as Error).message}`);
    }
  }

  return {
    model: config.model,
    mode: "live",
    async complete({ messages, tools, toolChoice, jsonSchema, reasoning, signal }) {
      const body = JSON.stringify({
        model: config.model, messages, temperature: 0,
        ...(reasoning && config.reasoning && { reasoning_effort: config.reasoning }),
        ...(tools && { tools: tools.map((tool) => ({ type: "function", function: tool })), tool_choice: typeof toolChoice === "object" ? { type: "function", function: toolChoice } : (toolChoice ?? "auto") }),
        ...(jsonSchema && { response_format: { type: "json_schema", json_schema: { ...jsonSchema, strict: true } } }),
      });
      for (let retries = 0; ; retries++) {
        let failure: ProviderError;
        let delay = Math.min(2000 * 2 ** retries, 30_000);
        try {
          const { response, text, ms } = await attempt(body, signal);
          if (response.ok) return { ...parseCompletion(text), retries, ms };
          const reason = errorText(text);
          if (response.status === 401 || response.status === 403) throw new ProviderError("auth", `The model refused the key (${response.status}).`);
          if (response.status === 429) {
            if (/per ?day/i.test(text)) throw new ProviderError("daily_quota", `The daily quota of ${config.model} is used up${/limit: (\d+)/.exec(text) ? ` (${/limit: (\d+)/.exec(text)![1]} requests)` : ""}. Try again tomorrow or choose another model with RETRIEVAL_MODEL.`);
            failure = new ProviderError("quota", `The model's quota is used up: ${reason}`);
            const asked = Number(/"retryDelay":\s*"([\d.]+)s"/.exec(text)?.[1] ?? /retry in ([\d.]+)s/i.exec(text)?.[1] ?? 0);
            delay = Math.max(delay, asked * 1000 + 500);
          } else if (response.status >= 500) failure = new ProviderError("unavailable", `The model is not available (${response.status}): ${reason}`);
          else throw new ProviderError("malformed", `The model refused the request (${response.status}): ${reason}`);
        } catch (error) {
          if (!(error instanceof ProviderError)) throw error;
          if (["auth", "budget", "malformed", "not_configured", "daily_quota"].includes(error.kind) || signal?.aborted) throw error;
          failure = error;
        }
        if (retries >= maxRetries) throw failure;
        await wait(delay);
      }
    },
  };
}

function errorText(text: string): string {
  try {
    const parsed = JSON.parse(text);
    const message = (Array.isArray(parsed) ? parsed[0] : parsed)?.error?.message;
    if (typeof message === "string") return message.split("\n").filter((line, index) => index === 0 || /per ?day/i.test(line)).join(" ").slice(0, 400);
  } catch {
    // Not JSON. The plain text below is all there is.
  }
  return text.slice(0, 200);
}

function parseCompletion(text: string): Omit<Completion, "retries" | "ms"> {
  let parsed: any;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new ProviderError("malformed", "The model's reply is not JSON.");
  }
  const message = parsed?.choices?.[0]?.message;
  if (!message || typeof message !== "object") throw new ProviderError("malformed", "The model's reply has no message.");
  const { prompt_tokens: input = 0, completion_tokens: output = 0, total_tokens: total = input + output } = parsed.usage ?? {};
  return {
    message: { ...message, role: "assistant" },
    usage: {
      input, output,
      cached: parsed.usage?.prompt_tokens_details?.cached_tokens ?? 0,
      // Some services leave thinking out of completion_tokens but count it in the total.
      reasoning: parsed.usage?.completion_tokens_details?.reasoning_tokens ?? Math.max(0, total - input - output),
    },
  };
}
