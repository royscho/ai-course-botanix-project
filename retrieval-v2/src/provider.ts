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
  /** The same for all requests that begin with the same text, so that the service finds what it has already read. */
  cacheKey?: string;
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

/** The two formats of OpenAI. Most services offer chat. OpenAI's own newer models call tools and think only in responses. */
export type Api = "chat" | "responses";
/** Headers that let a request in. With `renew` the last ones were refused. */
export type Access = (renew: boolean) => Promise<Record<string, string>>;
export type ModelConfig = { provider: string; api: Api; /** Whose login is used instead of a key. */ login: "codex" | null; baseUrl: string; apiKey: string; model: string; reasoning: string | null; requestsPerMinute: number; maxRequests: number; timeoutMs: number };

const presets = [
  { provider: "gemini", key: "GEMINI_API_KEY", baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai", model: "gemini-3.5-flash-lite", reasoning: "medium" },
  { provider: "openai", key: "OPENAI_API_KEY", baseUrl: "https://api.openai.com/v1", model: "", reasoning: null },
] as const;

/** Reads the model settings. RETRIEVAL_* wins over a key that is already in the environment. */
export function readModelConfig(env: NodeJS.ProcessEnv = process.env): ModelConfig | null {
  const text = (name: string) => env[name]?.trim() || null;
  const number = (name: string, fallback: number) => {
    const value = Number(text(name) ?? fallback);
    if (!Number.isFinite(value) || value <= 0) throw new ProviderError("not_configured", `${name} must be a positive number.`);
    return value;
  };
  const limits = { requestsPerMinute: number("RETRIEVAL_RPM", 12), maxRequests: number("RETRIEVAL_MAX_REQUESTS", 500), timeoutMs: number("RETRIEVAL_TIMEOUT_MS", 60_000) };
  const login = text("RETRIEVAL_LOGIN");
  if (login) {
    if (login !== "codex") throw new ProviderError("not_configured", "RETRIEVAL_LOGIN is codex or empty.");
    // The address is fixed, so the login cannot be sent anywhere else.
    if (text("RETRIEVAL_BASE_URL") || text("RETRIEVAL_API_KEY")) throw new ProviderError("not_configured", "Use RETRIEVAL_LOGIN or a key with its address, not both.");
    return { provider: "chatgpt", api: "responses", login, baseUrl: "https://chatgpt.com/backend-api/codex", apiKey: "", model: text("RETRIEVAL_MODEL") ?? "gpt-6-luna", reasoning: text("RETRIEVAL_REASONING") ?? "medium", ...limits };
  }
  const address = text("RETRIEVAL_BASE_URL")?.replace(/\/+$/, "") ?? null;
  const preset = presets.find(({ key, baseUrl: known }) => (address ? address === known : text(key)));
  const baseUrl = address ?? (text("RETRIEVAL_API_KEY") ? null : preset?.baseUrl) ?? null;
  const model = text("RETRIEVAL_MODEL") ?? (address ? null : preset?.model) ?? null;
  if (!baseUrl || !model) return null;
  const url = new URL(baseUrl);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.protocol !== "https:" && !local) throw new ProviderError("not_configured", "RETRIEVAL_BASE_URL must use https unless it is on this computer.");
  // A key found for one service is never sent to another address.
  const apiKey = text("RETRIEVAL_API_KEY") ?? (preset && baseUrl === preset.baseUrl ? text(preset.key) : null) ?? "";
  if (!apiKey && !local) return null;
  const api = text("RETRIEVAL_API") ?? (url.hostname === "api.openai.com" ? "responses" : "chat");
  if (api !== "chat" && api !== "responses") throw new ProviderError("not_configured", "RETRIEVAL_API is chat or responses.");
  return {
    provider: text("RETRIEVAL_API_KEY") || address ? url.hostname : preset!.provider,
    api, login: null, baseUrl, apiKey, model,
    reasoning: text("RETRIEVAL_REASONING") ?? (preset && baseUrl === preset.baseUrl ? preset.reasoning : null),
    ...limits,
  };
}

/** Unattended commands only use the model when the user switched it on. Asking a question is already a request to use it. */
export const liveAuthorized = (env: NodeJS.ProcessEnv = process.env) => /^(1|true|yes)$/i.test(env.RETRIEVAL_LIVE?.trim() ?? "");

const emptyUsage = (): Usage => ({ input: 0, cached: 0, output: 0, reasoning: 0 });
export const addUsage = (a: Usage, b: Usage): Usage => ({ input: a.input + b.input, cached: a.cached + b.cached, output: a.output + b.output, reasoning: a.reasoning + b.reasoning });
export { emptyUsage };

type Options = { access?: Access; fetch?: typeof fetch; wait?: (ms: number) => Promise<unknown>; maxRetries?: number };

/** Any service that speaks one of the two formats of OpenAI: Gemini, OpenAI, Azure, Ollama, LM Studio and others. */
export function openAiCompatible(config: ModelConfig, { access = async (): Promise<Record<string, string>> => (config.apiKey ? { Authorization: `Bearer ${config.apiKey}` } : {}), fetch: send = fetch, wait = sleep, maxRetries = 4 }: Options = {}): ChatProvider {
  const { path, write, read } = formats[config.api];
  let nextSlot = 0;
  let requests = 0;
  const pace = async () => {
    const now = Date.now();
    const at = Math.max(now, nextSlot);
    nextSlot = at + 60_000 / config.requestsPerMinute;
    if (at > now) await wait(at - now);
  };

  async function attempt(body: string, renew: boolean, cacheKey?: string, signal?: AbortSignal) {
    if (++requests > config.maxRequests) throw new ProviderError("budget", `The limit of ${config.maxRequests} requests was reached (RETRIEVAL_MAX_REQUESTS).`);
    await pace();
    const entry = await access(renew);
    const started = performance.now();
    const timeout = AbortSignal.timeout(config.timeoutMs);
    let response: Response;
    try {
      response = await send(`${config.baseUrl}${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...entry, ...(config.login && cacheKey && { session_id: cacheKey }) },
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
    async complete({ signal, ...request }) {
      const body = JSON.stringify({ model: config.model, ...write(request, config) });
      let renew = false;
      for (let retries = 0; ; retries++) {
        let failure: ProviderError;
        let delay = Math.min(2000 * 2 ** retries, 30_000);
        try {
          const { response, text, ms } = await attempt(body, renew, request.cacheKey, signal);
          if (response.ok) return { ...read(/^(event|data):/.test(text) ? readStream(text) : parseJson(text)), retries, ms };
          const reason = errorText(text);
          if (response.status === 401 && config.login && !renew) {
            // A login runs out after a while and can be renewed, once.
            renew = true;
            continue;
          }
          if (response.status === 401 || response.status === 403) throw new ProviderError("auth", `The model refused the key (${response.status}).`);
          if (response.status === 429) {
            if (/usage_limit_reached|usage_not_included/.test(text)) throw new ProviderError("daily_quota", `The ChatGPT plan has no usage left for now: ${reason}`);
            if (/per ?day/i.test(text)) throw new ProviderError("daily_quota", `The daily quota of ${config.model} is used up${/limit: (\d+)/.exec(text) ? ` (${/limit: (\d+)/.exec(text)![1]} requests)` : ""}. Try again tomorrow or choose another model with RETRIEVAL_MODEL.`);
            // Waiting does not bring back money.
            if (/credit_balance_exhausted|spend_limit_exceeded|insufficient_quota/.test(text)) throw new ProviderError("budget", `The account has no credit left or reached its spending limit: ${reason}`);
            failure = new ProviderError("quota", `The model's quota is used up: ${reason}`);
            const asked = Number(response.headers.get("retry-after") ?? /"retryDelay":\s*"([\d.]+)s"/.exec(text)?.[1] ?? /(?:retry|try again) in ([\d.]+)s/i.exec(text)?.[1]) || 0;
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

function parseJson(text: string): any {
  try {
    return JSON.parse(text);
  } catch {
    throw new ProviderError("malformed", "The model's reply is not JSON.");
  }
}

/** Puts the events of a stream together to the reply that a request without a stream returns. ChatGPT does not name the content type. */
function readStream(text: string): any {
  const events = text.split(/\r?\n/).filter((line) => line.startsWith("data:") && !line.includes("[DONE]")).map((line) => parseJson(line.slice(5)));
  const failed = events.find(({ type }) => type === "error");
  if (failed) throw new ProviderError("unavailable", `The model failed: ${String(failed.message ?? failed.error?.message ?? "no reason given").slice(0, 200)}`);
  const end = events.findLast(({ type }) => /^response\.(completed|incomplete|failed)$/.test(type))?.response;
  if (!end) throw new ProviderError("unavailable", "The model's reply broke off.");
  return { ...end, output: end.output?.length ? end.output : events.filter(({ type }) => type === "response.output_item.done").map(({ item }) => item) };
}

type Format = { path: string; write(request: Omit<Request, "signal">, config: ModelConfig): object; read(reply: any): Omit<Completion, "retries" | "ms"> };
const formats: Record<Api, Format> = {
  chat: { path: "/chat/completions", write: writeChat, read: readChat },
  responses: { path: "/responses", write: writeResponses, read: readResponses },
};

function writeChat({ messages, tools, toolChoice, jsonSchema, reasoning }: Request, config: ModelConfig) {
  return {
    messages, temperature: 0,
    ...(reasoning && config.reasoning && { reasoning_effort: config.reasoning }),
    ...(tools && { tools: tools.map((tool) => ({ type: "function", function: tool })), tool_choice: typeof toolChoice === "object" ? { type: "function", function: toolChoice } : (toolChoice ?? "auto") }),
    ...(jsonSchema && { response_format: { type: "json_schema", json_schema: { ...jsonSchema, strict: true } } }),
  };
}

function readChat(parsed: any): Omit<Completion, "retries" | "ms"> {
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

/** Nothing is stored at the service. What the model thought comes back encrypted and is sent along again, so it can go on from there. */
function writeResponses({ messages, tools, toolChoice, jsonSchema, reasoning, cacheKey }: Request, config: ModelConfig) {
  return {
    store: false,
    ...(cacheKey && { prompt_cache_key: cacheKey }),
    // A ChatGPT plan only answers as a stream.
    ...(config.login && { stream: true }),
    include: ["reasoning.encrypted_content"],
    instructions: messages.filter(({ role }) => role === "system").map(({ content }) => content).join("\n\n"),
    input: messages.flatMap((message): unknown[] => {
      if (message.role === "system") return [];
      if (message.role === "tool") return [{ type: "function_call_output", call_id: message.tool_call_id, output: message.content }];
      // A plan does not know the ids of replies that were not stored.
      if (message.role === "assistant" && Array.isArray(message.output)) return config.login ? message.output.map(({ id: _, ...item }) => item) : message.output;
      return [{ role: message.role, content: message.content ?? "" }];
    }),
    // These models refuse a temperature.
    ...(reasoning && config.reasoning && { reasoning: { effort: config.reasoning } }),
    // Strict is the default here, and it would make every optional filter of a tool required.
    ...(tools && { tools: tools.map((tool) => ({ type: "function", ...tool, strict: false })), tool_choice: typeof toolChoice === "object" ? { type: "function", ...toolChoice } : (toolChoice ?? "auto") }),
    ...(jsonSchema && { text: { format: { type: "json_schema", ...jsonSchema, strict: true } } }),
  };
}

function readResponses(parsed: any): Omit<Completion, "retries" | "ms"> {
  const { output, status, error, incomplete_details: cut, usage } = parsed ?? {};
  if (status === "failed") throw new ProviderError("unavailable", `The model failed: ${String(error?.message ?? "no reason given").slice(0, 200)}`);
  // The service sometimes ends a reply early for a reason of its own. Asking again helps then.
  if (status === "incomplete" && !/content_filter|max_output_tokens/.test(String(cut?.reason))) throw new ProviderError("unavailable", `The model's reply was cut off: ${String(cut?.reason ?? "no reason given").slice(0, 200)}`);
  if (status === "incomplete") throw new ProviderError("malformed", `The model's reply was cut off: ${String(cut?.reason ?? "no reason given").slice(0, 200)}`);
  if (!Array.isArray(output) || output.length === 0) throw new ProviderError("malformed", "The model's reply has no message.");
  const calls: ToolCall[] = output.filter(({ type }) => type === "function_call").map(({ call_id, name, arguments: text }) => ({ id: call_id, type: "function", function: { name, arguments: text } }));
  const content = output.filter(({ type }) => type === "message").flatMap(({ content: parts }) => parts ?? []).map(({ text, refusal }) => text ?? refusal ?? "").join("");
  return {
    message: { role: "assistant", content: content || null, ...(calls.length > 0 && { tool_calls: calls }), output },
    usage: { input: usage?.input_tokens ?? 0, cached: usage?.input_tokens_details?.cached_tokens ?? 0, output: usage?.output_tokens ?? 0, reasoning: usage?.output_tokens_details?.reasoning_tokens ?? 0 },
  };
}
