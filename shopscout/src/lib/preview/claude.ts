import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { z } from "zod";
import type { ModelCaller } from "./writer";

/**
 * Claude API caller, server side only. Model comes from CLAUDE_MODEL.
 * Structured output (Zod) shapes the reply; writer.ts validates it again and checks claims.
 * Refusal fallback ("default" routing) is on, so a safety decline is retried server-side.
 */
export function createClaudeCaller(apiKey: string, model: string, schema: z.ZodType): ModelCaller {
  const client = new Anthropic({ apiKey, timeout: 60_000, maxRetries: 2 });

  return async ({ system, prompt, feedback }) => {
    const response = await client.beta.messages.parse({
      model,
      max_tokens: 8000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "medium", format: betaZodOutputFormat(schema) },
      system,
      messages: [
        { role: "user", content: prompt },
        ...(feedback ? [{ role: "user" as const, content: feedback }] : []),
      ],
    });

    if (response.stop_reason !== "end_turn") {
      throw new Error(`Claude stopped with "${response.stop_reason}"`);
    }
    if (!response.parsed_output) throw new Error("Claude returned nothing usable");
    return response.parsed_output;
  };
}
