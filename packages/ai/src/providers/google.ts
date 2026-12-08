import { ApiError, FinishReason, GoogleGenAI } from "@google/genai";
import {
  kindFromStatus,
  ProviderError,
  type ExtractRequest,
  type ProviderEvent,
  type Usage,
  type VisionProvider,
} from "../types";

/**
 * Google Gemini adapter (`@google/genai`). Uses `responseMimeType:
 * "application/json"` with `responseJsonSchema` and streams the JSON text.
 */
export class GoogleProvider implements VisionProvider {
  readonly id = "google" as const;
  private readonly client: GoogleGenAI;

  constructor(
    apiKey: string,
    readonly model: string,
  ) {
    this.client = new GoogleGenAI({ apiKey });
  }

  async *extract(req: ExtractRequest): AsyncIterable<ProviderEvent> {
    const usage: Usage = { inputTokens: 0, outputTokens: 0 };
    let text = "";
    let finish: FinishReason | undefined;
    try {
      const stream = await this.client.models.generateContentStream({
        model: this.model,
        contents: [
          {
            role: "user",
            parts: [
              ...req.images.map((img) => ({
                inlineData: { mimeType: img.mediaType, data: img.data },
              })),
              { text: req.user },
            ],
          },
        ],
        config: {
          systemInstruction: req.system,
          responseMimeType: "application/json",
          responseJsonSchema: req.schema.schema,
          maxOutputTokens: req.maxOutputTokens ?? 32000,
          abortSignal: req.signal,
        },
      });
      for await (const chunk of stream) {
        const piece = chunk.text;
        if (piece) {
          text += piece;
          yield { type: "delta", text: piece };
        }
        const reason = chunk.candidates?.[0]?.finishReason;
        if (reason) finish = reason;
        if (chunk.promptFeedback?.blockReason) {
          throw new ProviderError("refusal", `Gemini blocked: ${chunk.promptFeedback.blockReason}`);
        }
        const meta = chunk.usageMetadata;
        if (meta) {
          usage.inputTokens = meta.promptTokenCount ?? usage.inputTokens;
          usage.outputTokens = meta.candidatesTokenCount ?? usage.outputTokens;
          yield { type: "usage", usage: { ...usage } };
        }
      }
    } catch (err) {
      throw toProviderError(err, req.signal);
    }
    if (finish === FinishReason.MAX_TOKENS) {
      throw new ProviderError("truncated", "Gemini output hit maxOutputTokens");
    }
    if (finish === FinishReason.SAFETY || finish === FinishReason.PROHIBITED_CONTENT) {
      throw new ProviderError("refusal", `Gemini stopped: ${finish}`);
    }
    yield { type: "final", text, usage };
  }
}

function toProviderError(err: unknown, signal: AbortSignal | undefined): ProviderError {
  if (err instanceof ProviderError) return err;
  if (signal?.aborted) return new ProviderError("aborted", "Request cancelled", { cause: err });
  if (err instanceof ApiError) {
    return new ProviderError(kindFromStatus(err.status), `Gemini ${err.status}: ${err.message}`, {
      status: err.status,
      cause: err,
    });
  }
  return new ProviderError("network", err instanceof Error ? err.message : String(err), {
    cause: err,
  });
}
