import OpenAI from "openai";
import {
  kindFromStatus,
  ProviderError,
  retryAfterSeconds,
  type ExtractRequest,
  type ProviderEvent,
  type ProviderId,
  type Usage,
  type VisionProvider,
} from "../types";

/**
 * OpenAI Chat Completions adapter, also used for OpenAI-compatible servers
 * (Ollama, vLLM, OpenRouter) through `baseURL`. Uses
 * `response_format: { type: "json_schema", strict: true }` and streams the
 * JSON text. Chat Completions is used rather than the Responses API because
 * it is the one shape every compatible server implements.
 */
export class OpenAIProvider implements VisionProvider {
  private readonly client: OpenAI;

  constructor(
    readonly id: Extract<ProviderId, "openai" | "openai-compatible">,
    apiKey: string,
    readonly model: string,
    baseURL?: string,
  ) {
    this.client = new OpenAI({
      apiKey,
      ...(baseURL ? { baseURL } : {}),
      maxRetries: 0,
      dangerouslyAllowBrowser: true,
    });
  }

  async *extract(req: ExtractRequest): AsyncIterable<ProviderEvent> {
    const usage: Usage = { inputTokens: 0, outputTokens: 0 };
    let text = "";
    let finish: string | null = null;
    try {
      const stream = await this.client.chat.completions.create(
        {
          model: this.model,
          stream: true,
          stream_options: { include_usage: true },
          max_completion_tokens: req.maxOutputTokens ?? 32000,
          response_format: {
            type: "json_schema",
            json_schema: { name: req.schema.name, schema: req.schema.schema, strict: true },
          },
          messages: [
            { role: "system", content: req.system },
            {
              role: "user",
              content: [
                ...req.images.map((img): OpenAI.Chat.ChatCompletionContentPartImage => ({
                  type: "image_url",
                  image_url: { url: `data:${img.mediaType};base64,${img.data}`, detail: "high" },
                })),
                { type: "text", text: req.user },
              ],
            },
          ],
        },
        { signal: req.signal },
      );
      for await (const chunk of stream) {
        const choice = chunk.choices[0];
        const delta = choice?.delta;
        if (delta?.refusal) {
          throw new ProviderError("refusal", `${this.id} refused: ${delta.refusal}`);
        }
        if (delta?.content) {
          text += delta.content;
          yield { type: "delta", text: delta.content };
        }
        if (choice?.finish_reason) finish = choice.finish_reason;
        if (chunk.usage) {
          usage.inputTokens = chunk.usage.prompt_tokens;
          usage.outputTokens = chunk.usage.completion_tokens;
          yield { type: "usage", usage: { ...usage } };
        }
      }
    } catch (err) {
      throw toProviderError(this.id, err);
    }
    if (finish === "length") {
      throw new ProviderError("truncated", `${this.id} output hit the token limit`);
    }
    if (finish === "content_filter") {
      throw new ProviderError("refusal", `${this.id} stopped on its content filter`);
    }
    yield { type: "final", text, usage };
  }
}

function toProviderError(id: string, err: unknown): ProviderError {
  if (err instanceof ProviderError) return err;
  if (err instanceof OpenAI.APIUserAbortError) {
    return new ProviderError("aborted", "Request cancelled", { cause: err });
  }
  if (err instanceof OpenAI.APIConnectionError) {
    return new ProviderError("network", `Could not reach ${id}`, { cause: err });
  }
  if (err instanceof OpenAI.APIError) {
    return new ProviderError(kindFromStatus(err.status), `${id} ${err.status}: ${err.message}`, {
      status: err.status,
      retryAfter: retryAfterSeconds(err.headers),
      cause: err,
    });
  }
  return new ProviderError("network", err instanceof Error ? err.message : String(err), {
    cause: err,
  });
}
