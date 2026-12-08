import { afterEach, describe, expect, it, vi } from "vitest";
import { passOutputSchema } from "./provider-schema";
import { createProvider } from "./providers";
import { ProviderError, type ExtractRequest, type ProviderEvent } from "./types";

/**
 * Adapter tests: `fetch` is stubbed with each provider's documented SSE wire
 * format, so these check request shape and stream handling with no network.
 */

const JSON_OUT = '{"walls":[],"openings":[],"stairs":[],"fixtures":[]}';
const PIECES = [JSON_OUT.slice(0, 20), JSON_OUT.slice(20)];

function request(signal?: AbortSignal): ExtractRequest {
  return {
    images: [{ mediaType: "image/png", data: "aGVsbG8=", width: 4, height: 2 }],
    system: "SYSTEM",
    user: "USER",
    schema: passOutputSchema("pass-b"),
    ...(signal ? { signal } : {}),
  };
}

function sse(events: (string | { event?: string; data: unknown })[]): Response {
  const body = events
    .map((e) =>
      typeof e === "string"
        ? `data: ${e}\n\n`
        : `${e.event ? `event: ${e.event}\n` : ""}data: ${JSON.stringify(e.data)}\n\n`,
    )
    .join("");
  return new Response(body, { status: 200, headers: { "content-type": "text/event-stream" } });
}

interface Captured {
  url: string;
  body: Record<string, unknown>;
  headers: Headers;
}

function stubFetch(response: () => Response): Captured[] {
  const calls: Captured[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = input instanceof Request ? input.url : String(input);
      const raw = init?.body ?? (input instanceof Request ? await input.text() : "{}");
      calls.push({
        url,
        body: JSON.parse(typeof raw === "string" ? raw : "{}") as Record<string, unknown>,
        headers: new Headers(init?.headers ?? (input instanceof Request ? input.headers : {})),
      });
      return response();
    }),
  );
  return calls;
}

async function collect(it: AsyncIterable<ProviderEvent>): Promise<ProviderEvent[]> {
  const out: ProviderEvent[] = [];
  for await (const e of it) out.push(e);
  return out;
}

function anthropicStream(stopReason: string): Response {
  return sse([
    {
      event: "message_start",
      data: {
        type: "message_start",
        message: {
          id: "msg_1",
          type: "message",
          role: "assistant",
          model: "claude-opus-5-5",
          content: [],
          stop_reason: null,
          stop_sequence: null,
          usage: { input_tokens: 1200, output_tokens: 1 },
        },
      },
    },
    {
      event: "content_block_start",
      data: { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } },
    },
    ...PIECES.map((text) => ({
      event: "content_block_delta",
      data: { type: "content_block_delta", index: 0, delta: { type: "text_delta", text } },
    })),
    { event: "content_block_stop", data: { type: "content_block_stop", index: 0 } },
    {
      event: "message_delta",
      data: {
        type: "message_delta",
        delta: { stop_reason: stopReason, stop_sequence: null },
        usage: { output_tokens: 42 },
      },
    },
    { event: "message_stop", data: { type: "message_stop" } },
  ]);
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("AnthropicProvider", () => {
  it("sends structured output with the image and streams the JSON", async () => {
    const calls = stubFetch(() => anthropicStream("end_turn"));
    const provider = createProvider({ provider: "anthropic", apiKey: "sk-test" });
    const events = await collect(provider.extract(request()));

    const body = calls[0]!.body as {
      model: string;
      output_config: { effort: string; format: { type: string; schema: unknown } };
      messages: { content: { type: string; source?: { media_type: string } }[] }[];
      fallbacks?: string;
      stream: boolean;
    };
    expect(body.model).toBe("claude-opus-5-5");
    expect(body.stream).toBe(true);
    expect(body.output_config.effort).toBe("high");
    expect(body.output_config.format).toEqual({
      type: "json_schema",
      schema: passOutputSchema("pass-b").schema,
    });
    expect(body.messages[0]!.content[0]).toMatchObject({
      type: "image",
      source: { media_type: "image/png" },
    });
    expect(body.fallbacks).toBe("default");
    expect(calls[0]!.headers.get("anthropic-beta")).toContain("server-side-fallback-2026-07-01");

    const text = events.flatMap((e) => (e.type === "delta" ? [e.text] : [])).join("");
    expect(text).toBe(JSON_OUT);
    expect(events.at(-1)).toEqual({
      type: "final",
      text: JSON_OUT,
      usage: { inputTokens: 1200, outputTokens: 42 },
    });
  });

  it("does not send fallbacks for models without server-side fallback", async () => {
    const calls = stubFetch(() => anthropicStream("end_turn"));
    const provider = createProvider({
      provider: "anthropic",
      apiKey: "k",
      model: "claude-haiku-4-5",
    });
    await collect(provider.extract(request()));
    expect(calls[0]!.body.fallbacks).toBeUndefined();
  });

  it("reports a refusal and a truncation as non-retryable errors", async () => {
    stubFetch(() => anthropicStream("refusal"));
    const provider = createProvider({ provider: "anthropic", apiKey: "k" });
    await expect(collect(provider.extract(request()))).rejects.toMatchObject({
      kind: "refusal",
      retryable: false,
    });
    stubFetch(() => anthropicStream("max_tokens"));
    const fresh = createProvider({ provider: "anthropic", apiKey: "k" });
    await expect(collect(fresh.extract(request()))).rejects.toMatchObject({ kind: "truncated" });
  });

  it("maps 429 to a retryable rate-limit error with retry-after", async () => {
    stubFetch(
      () =>
        new Response(JSON.stringify({ type: "error", error: { type: "rate_limit_error" } }), {
          status: 429,
          headers: { "content-type": "application/json", "retry-after": "7" },
        }),
    );
    const provider = createProvider({ provider: "anthropic", apiKey: "k" });
    const err = await collect(provider.extract(request())).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ProviderError);
    expect(err).toMatchObject({ kind: "rate-limit", status: 429, retryable: true, retryAfter: 7 });
  });

  it("maps an aborted signal to an aborted error", async () => {
    stubFetch(() => anthropicStream("end_turn"));
    const controller = new AbortController();
    controller.abort();
    const provider = createProvider({ provider: "anthropic", apiKey: "k" });
    await expect(collect(provider.extract(request(controller.signal)))).rejects.toMatchObject({
      kind: "aborted",
    });
  });
});

function openaiStream(finish: string): Response {
  const base = { id: "c1", object: "chat.completion.chunk", created: 1, model: "gpt-5.5" };
  return sse([
    ...PIECES.map((content) =>
      JSON.stringify({ ...base, choices: [{ index: 0, delta: { content }, finish_reason: null }] }),
    ),
    JSON.stringify({ ...base, choices: [{ index: 0, delta: {}, finish_reason: finish }] }),
    JSON.stringify({
      ...base,
      choices: [],
      usage: { prompt_tokens: 900, completion_tokens: 30, total_tokens: 930 },
    }),
    "[DONE]",
  ]);
}

describe("OpenAIProvider", () => {
  it("sends a strict json_schema response format and streams the JSON", async () => {
    const calls = stubFetch(() => openaiStream("stop"));
    const provider = createProvider({ provider: "openai", apiKey: "sk-test" });
    const events = await collect(provider.extract(request()));

    expect(calls[0]!.url).toBe("https://api.openai.com/v1/chat/completions");
    const body = calls[0]!.body as {
      model: string;
      response_format: { type: string; json_schema: { name: string; strict: boolean } };
      messages: { role: string; content: unknown }[];
    };
    expect(body.model).toBe("gpt-5.5");
    expect(body.response_format.type).toBe("json_schema");
    expect(body.response_format.json_schema).toMatchObject({ name: "pass_b", strict: true });
    expect(body.messages[1]!.content).toEqual([
      { type: "image_url", image_url: { url: "data:image/png;base64,aGVsbG8=", detail: "high" } },
      { type: "text", text: "USER" },
    ]);
    expect(events.at(-1)).toEqual({
      type: "final",
      text: JSON_OUT,
      usage: { inputTokens: 900, outputTokens: 30 },
    });
  });

  it("sends OpenAI-compatible requests to the custom base URL", async () => {
    const calls = stubFetch(() => openaiStream("stop"));
    const provider = createProvider({
      provider: "openai-compatible",
      apiKey: "ollama",
      model: "qwen3-vl",
      baseURL: "http://localhost:11434/v1",
    });
    await collect(provider.extract(request()));
    expect(calls[0]!.url).toBe("http://localhost:11434/v1/chat/completions");
    expect(() =>
      createProvider({ provider: "openai-compatible", apiKey: "k", model: "m" }),
    ).toThrow(/base URL/);
  });

  it("treats finish_reason length as truncation", async () => {
    stubFetch(() => openaiStream("length"));
    const provider = createProvider({ provider: "openai", apiKey: "k" });
    await expect(collect(provider.extract(request()))).rejects.toMatchObject({ kind: "truncated" });
  });

  it("maps 503 to a retryable server error", async () => {
    stubFetch(() => new Response("{}", { status: 503 }));
    const provider = createProvider({ provider: "openai", apiKey: "k" });
    await expect(collect(provider.extract(request()))).rejects.toMatchObject({
      kind: "server",
      retryable: true,
    });
  });
});

function geminiStream(finish: string): Response {
  return sse([
    ...PIECES.map((text) =>
      JSON.stringify({ candidates: [{ content: { role: "model", parts: [{ text }] }, index: 0 }] }),
    ),
    JSON.stringify({
      candidates: [{ content: { role: "model", parts: [{ text: "" }] }, finishReason: finish }],
      usageMetadata: { promptTokenCount: 800, candidatesTokenCount: 25, totalTokenCount: 825 },
    }),
  ]);
}

describe("GoogleProvider", () => {
  it("sends responseJsonSchema with inline image data and streams the JSON", async () => {
    const calls = stubFetch(() => geminiStream("STOP"));
    const provider = createProvider({ provider: "google", apiKey: "g-test" });
    const events = await collect(provider.extract(request()));

    expect(calls[0]!.url).toContain("models/gemini-3.8-flash:streamGenerateContent");
    const body = calls[0]!.body as {
      generationConfig: { responseMimeType: string; responseJsonSchema: unknown };
      contents: { parts: Record<string, unknown>[] }[];
    };
    expect(body.generationConfig.responseMimeType).toBe("application/json");
    expect(body.generationConfig.responseJsonSchema).toEqual(passOutputSchema("pass-b").schema);
    expect(body.contents[0]!.parts[0]).toEqual({
      inlineData: { mimeType: "image/png", data: "aGVsbG8=" },
    });
    expect(events.at(-1)).toEqual({
      type: "final",
      text: JSON_OUT,
      usage: { inputTokens: 800, outputTokens: 25 },
    });
  });

  it("treats MAX_TOKENS as truncation", async () => {
    stubFetch(() => geminiStream("MAX_TOKENS"));
    const provider = createProvider({ provider: "google", apiKey: "k" });
    await expect(collect(provider.extract(request()))).rejects.toMatchObject({ kind: "truncated" });
  });
});
