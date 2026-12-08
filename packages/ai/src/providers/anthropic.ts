import Anthropic from "@anthropic-ai/sdk";
import {
  kindFromStatus,
  ProviderError,
  retryAfterSeconds,
  type ExtractRequest,
  type ProviderEvent,
  type Usage,
  type VisionProvider,
} from "../types";

/**
 * Models that accept the server-side refusal fallback (`fallbacks: "default"`,
 * beta `server-side-fallback-2026-07-01`). Other Claude models are called
 * without it.
 */
const FALLBACK_MODELS = /^claude-(opus-5-5|opus-5|sonnet-5-5|fable-5-[12]|fable-5)$/;

/**
 * Anthropic Messages API adapter. Uses structured outputs
 * (`output_config.format` with a JSON Schema) and streams the JSON text.
 * Thinking stays adaptive (the default on current models) and effort is set
 * to `high`: plan reading is precision work.
 */
export class AnthropicProvider implements VisionProvider {
  readonly id = "anthropic" as const;
  private readonly client: Anthropic;

  constructor(
    apiKey: string,
    readonly model: string,
  ) {
    // Retries are owned by the pipeline so every provider backs off the same way.
    this.client = new Anthropic({ apiKey, maxRetries: 0, dangerouslyAllowBrowser: true });
  }

  async *extract(req: ExtractRequest): AsyncIterable<ProviderEvent> {
    const content: Anthropic.Beta.BetaContentBlockParam[] = [
      ...req.images.map((img): Anthropic.Beta.BetaImageBlockParam => ({
        type: "image",
        source: { type: "base64", media_type: img.mediaType, data: img.data },
      })),
      { type: "text", text: req.user },
    ];
    const useFallback = FALLBACK_MODELS.test(this.model);
    const usage: Usage = { inputTokens: 0, outputTokens: 0 };
    let text = "";

    try {
      const stream = this.client.beta.messages.stream(
        {
          model: this.model,
          max_tokens: req.maxOutputTokens ?? 64000,
          system: req.system,
          messages: [{ role: "user", content }],
          output_config: {
            effort: "high",
            format: { type: "json_schema", schema: req.schema.schema },
          },
          ...(useFallback
            ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const }
            : {}),
        },
        { signal: req.signal },
      );

      for await (const event of stream) {
        if (event.type === "message_start") {
          usage.inputTokens = event.message.usage.input_tokens;
        } else if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
          text += event.delta.text;
          yield { type: "delta", text: event.delta.text };
        } else if (event.type === "message_delta") {
          usage.outputTokens = event.usage.output_tokens;
          yield { type: "usage", usage: { ...usage } };
        }
      }

      const message = await stream.finalMessage();
      if (message.stop_reason === "refusal") {
        const detail = message.stop_details?.explanation ?? "the model declined the request";
        throw new ProviderError("refusal", `Anthropic refused: ${detail}`);
      }
      if (message.stop_reason === "max_tokens") {
        throw new ProviderError(
          "truncated",
          "Anthropic output hit max_tokens before the JSON ended",
        );
      }
      usage.inputTokens = message.usage.input_tokens;
      usage.outputTokens = message.usage.output_tokens;
      yield { type: "final", text, usage };
    } catch (err) {
      throw toProviderError(err);
    }
  }
}

function toProviderError(err: unknown): ProviderError {
  if (err instanceof ProviderError) return err;
  if (err instanceof Anthropic.APIUserAbortError) {
    return new ProviderError("aborted", "Request cancelled", { cause: err });
  }
  if (err instanceof Anthropic.APIConnectionError) {
    return new ProviderError("network", "Could not reach Anthropic", { cause: err });
  }
  if (err instanceof Anthropic.APIError) {
    return new ProviderError(
      kindFromStatus(err.status),
      `Anthropic ${err.status}: ${err.message}`,
      {
        status: err.status,
        retryAfter: retryAfterSeconds(err.headers),
        cause: err,
      },
    );
  }
  return new ProviderError("network", err instanceof Error ? err.message : String(err), {
    cause: err,
  });
}
