import type { ProviderConfig, ProviderId, VisionProvider } from "../types";
import { AnthropicProvider } from "./anthropic";
import { GoogleProvider } from "./google";
import { OpenAIProvider } from "./openai";

/**
 * Default model per provider. Users can type any model id in the BYOK panel;
 * these are only starting points. `openai-compatible` has no sensible default
 * because it depends on what the server hosts.
 */
export const DEFAULT_MODELS: Record<ProviderId, string | undefined> = {
  anthropic: "claude-opus-5-5",
  openai: "gpt-5.5",
  google: "gemini-3.8-flash",
  "openai-compatible": undefined,
};

/** Builds the adapter for a provider config. Throws on a missing model or base URL. */
export function createProvider(config: ProviderConfig): VisionProvider {
  const model = config.model?.trim() || DEFAULT_MODELS[config.provider];
  if (!model) throw new Error(`A model id is required for ${config.provider}`);
  switch (config.provider) {
    case "anthropic":
      return new AnthropicProvider(config.apiKey, model);
    case "openai":
      return new OpenAIProvider("openai", config.apiKey, model);
    case "google":
      return new GoogleProvider(config.apiKey, model);
    case "openai-compatible":
      if (!config.baseURL)
        throw new Error("A base URL is required for an OpenAI-compatible server");
      return new OpenAIProvider("openai-compatible", config.apiKey, model, config.baseURL);
  }
}
