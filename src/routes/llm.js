import { getConfig, isOllamaConfigured } from "../ollama.js";

export async function checkOllamaHealth(log) {
  if (!isOllamaConfigured()) {
    return {
      configured: false,
      reachable: false,
      reason: "OLLAMA_BASE_URL is not set",
    };
  }

  const { baseUrl, model } = getConfig();

  try {
    const tagsResponse = await fetch(`${baseUrl}/api/tags`);
    if (!tagsResponse.ok) {
      return {
        configured: true,
        reachable: false,
        baseUrl,
        model,
        reason: `Ollama /api/tags returned ${tagsResponse.status}`,
      };
    }

    const tagsData = await tagsResponse.json();
    const models = (tagsData.models ?? []).map((entry) => entry.name);
    const modelAvailable = models.some(
      (name) => name === model || name.startsWith(`${model}:`),
    );

    return {
      configured: true,
      reachable: true,
      baseUrl,
      model,
      modelAvailable,
      models,
    };
  } catch (error) {
    log?.error({ err: error, baseUrl }, "Ollama health check failed");

    return {
      configured: true,
      reachable: false,
      baseUrl,
      model,
      reason: error.message,
    };
  }
}

export function registerLlmRoutes(fastify) {
  fastify.get("/api/llm/status", async () => checkOllamaHealth(fastify.log));
}
