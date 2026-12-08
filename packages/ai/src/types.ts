/**
 * The provider abstraction (PLAN.md §6.1). A {@link VisionProvider} sends one
 * image-plus-prompt request in the provider's structured-output mode and
 * streams the JSON text back. It never parses free text with regexes and
 * never sees a mesh: the schema is always one of the `@habai/schema` pass
 * schemas.
 */

/** Image formats every supported provider accepts. */
export type ImageMediaType = "image/png" | "image/jpeg" | "image/webp";

/** One image, already rasterized and downscaled by the caller. */
export interface ImageInput {
  mediaType: ImageMediaType;
  /** Base64 without a `data:` prefix. */
  data: string;
  /** Pixel size, used to map normalized coordinates back to the image. */
  width: number;
  height: number;
}

/** A JSON Schema the provider must constrain its output to. */
export interface OutputSchema {
  /** Short identifier (`a-z`, `0-9`, `_`), sent where the API wants a name. */
  name: string;
  /** Provider-safe JSON Schema (see {@link toProviderSchema}). */
  schema: Record<string, unknown>;
}

/** One request to a vision model. */
export interface ExtractRequest {
  images: ImageInput[];
  system: string;
  user: string;
  schema: OutputSchema;
  signal?: AbortSignal;
  /** Upper bound on output tokens. Adapters pick a sensible default. */
  maxOutputTokens?: number;
}

/** Token counts for one request. */
export interface Usage {
  inputTokens: number;
  outputTokens: number;
}

/**
 * What a provider streams. `delta` carries the next chunk of JSON text;
 * concatenated, the deltas equal `final.text`.
 */
export type ProviderEvent =
  | { type: "delta"; text: string }
  | { type: "usage"; usage: Usage }
  | { type: "final"; text: string; usage: Usage };

/** A vision model behind one provider's API. */
export interface VisionProvider {
  /** Provider id, for example `"anthropic"`. */
  readonly id: ProviderId;
  /** Model id sent to the API. */
  readonly model: string;
  /** Streams one structured-output request. Throws {@link ProviderError}. */
  extract(req: ExtractRequest): AsyncIterable<ProviderEvent>;
}

/** Supported provider kinds. */
export type ProviderId = "anthropic" | "openai" | "google" | "openai-compatible";

/** How to reach a provider. The key is held only for the life of one request. */
export interface ProviderConfig {
  provider: ProviderId;
  apiKey: string;
  /** Model id. Defaults per provider (see `DEFAULT_MODELS`). */
  model?: string;
  /** Required for `openai-compatible` (Ollama, vLLM, OpenRouter). */
  baseURL?: string;
}

/** Why a provider call failed, normalized across SDKs. */
export type ProviderErrorKind =
  | "auth"
  | "rate-limit"
  | "server"
  | "bad-request"
  | "refusal"
  | "truncated"
  | "aborted"
  | "network";

/**
 * A provider failure. `retryable` is true for rate limits, 5xx and dropped
 * connections; the pipeline retries those with exponential backoff.
 */
export class ProviderError extends Error {
  readonly kind: ProviderErrorKind;
  readonly status: number | undefined;
  readonly retryable: boolean;
  /** Seconds the provider asked us to wait, when it said. */
  readonly retryAfter: number | undefined;

  constructor(
    kind: ProviderErrorKind,
    message: string,
    opts: { status?: number; retryAfter?: number; cause?: unknown } = {},
  ) {
    super(message, { cause: opts.cause });
    this.name = "ProviderError";
    this.kind = kind;
    this.status = opts.status;
    this.retryAfter = opts.retryAfter;
    this.retryable = kind === "rate-limit" || kind === "server" || kind === "network";
  }
}

/** Maps an HTTP status to an error kind. */
export function kindFromStatus(status: number | undefined): ProviderErrorKind {
  if (status === undefined) return "network";
  if (status === 401 || status === 403) return "auth";
  if (status === 429) return "rate-limit";
  if (status === 408 || status === 409 || status >= 500) return "server";
  return "bad-request";
}

/** Reads a `retry-after` header value in seconds, if present and numeric. */
export function retryAfterSeconds(headers: Headers | undefined): number | undefined {
  const raw = headers?.get("retry-after");
  if (!raw) return undefined;
  const seconds = Number(raw);
  return Number.isFinite(seconds) && seconds >= 0 ? seconds : undefined;
}
