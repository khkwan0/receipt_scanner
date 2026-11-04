import {
  analyzeReceiptText,
  isOllamaConfigured,
  saveOllamaResponse,
} from "../ollama.js";
import {
  getOcrProvider,
  getProviderStatus,
  listOcrProviders,
  resolveImagePath,
  runOcr,
  saveOcrText,
  setOcrProvider,
} from "../ocr/index.js";

export function registerOcrRoutes(fastify, { imageDir, ocrLanguages }) {
  fastify.get("/api/ocr/provider", async () => ({
    provider: getOcrProvider(),
    available: listOcrProviders(),
    providers: getProviderStatus(),
  }));

  fastify.put("/api/ocr/provider", async (request, reply) => {
    const { provider } = request.body ?? {};

    if (!provider) {
      return reply.code(400).send({ error: "provider is required" });
    }

    try {
      const activeProvider = await setOcrProvider(provider);
      return { provider: activeProvider };
    } catch (error) {
      return reply.code(400).send({ error: error.message });
    }
  });

  fastify.post("/api/ocr", async (request, reply) => {
    const { filePath, provider } = request.body ?? {};

    if (!filePath) {
      return reply.code(400).send({ error: "filePath is required" });
    }

    try {
      const resolvedPath = resolveImagePath(imageDir, filePath);
      const { provider: usedProvider, text } = await runOcr(resolvedPath, {
        provider,
        languages: ocrLanguages,
        languageHints: ocrLanguages.split("+").map((lang) => {
          if (lang === "eng") {
            return "en";
          }

          if (lang === "tha") {
            return "th";
          }

          return lang;
        }),
      });
      const textPath = await saveOcrText(resolvedPath, text);

      let ollama = null;
      if (isOllamaConfigured()) {
        const result = await analyzeReceiptText({
          ocrTexts: [text],
          log: fastify.log,
        });
        const ollamaPath = await saveOllamaResponse(resolvedPath, result.data);
        ollama = {
          model: result.model,
          outputPath: ollamaPath,
          data: result.data,
          durationMs: result.durationMs,
        };
      }

      return {
        provider: usedProvider,
        filePath: resolvedPath,
        textPath,
        text,
        ollama,
      };
    } catch (error) {
      if (error.message === "Invalid file path") {
        return reply.code(400).send({ error: error.message });
      }

      if (error.code === "ENOENT") {
        return reply.code(404).send({ error: "Image file not found" });
      }

      fastify.log.error({ err: error }, "OCR API request failed");
      return reply.code(500).send({ error: error.message });
    }
  });
}
