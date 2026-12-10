import Anthropic from "@anthropic-ai/sdk";
import type { Env } from "../../config/env.js";
import { AiExtractionError } from "./errors.js";

/** The settings the AI layer reads. Pass the validated `env`. */
export type AiEnv = Pick<Env, "ANTHROPIC_API_KEY">;

/**
 * A Claude API client for the configured key. The key is passed explicitly
 * so the server never falls back to credentials on the machine it runs on.
 */
export function createAnthropicClient(env: AiEnv): Anthropic {
  if (!env.ANTHROPIC_API_KEY) {
    throw new AiExtractionError({
      code: "NOT_CONFIGURED",
      message: "ANTHROPIC_API_KEY is not set.",
      retryable: false,
    });
  }
  return new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
}
