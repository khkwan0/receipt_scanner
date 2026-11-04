import Fastify from "fastify";
import { authorizeAdminRequest, isAdminAuthEnabled } from "./auth.js";
import { groupMessageEvents, verifySignature } from "./line.js";
import { handleInboundMessage } from "./handle-inbound.js";
import { initOcr } from "./ocr/index.js";
import { isOllamaConfigured } from "./ollama.js";
import { registerOcrRoutes } from "./routes/ocr.js";
import { registerLlmRoutes } from "./routes/llm.js";

const fastify = Fastify({ logger: true });

const channelSecret = process.env.LINE_CHANNEL_SECRET ?? "";
const channelAccessToken = process.env.LINE_CHANNEL_ACCESS_TOKEN ?? "";
const imageDir = process.env.IMAGE_DIR ?? "/app/data/images";
const ocrLanguages = process.env.OCR_LANGUAGES ?? "eng+tha";
const adminApiKey = process.env.ADMIN_API_KEY ?? "";
const ollamaBaseUrl = process.env.OLLAMA_BASE_URL ?? "";
const ollamaModel = process.env.OLLAMA_MODEL ?? "qwen3.5:4b";

if (!channelSecret) {
  fastify.log.error(
    "LINE_CHANNEL_SECRET is not set; LINE webhooks will be rejected until it is configured",
  );
} else {
  fastify.log.info("LINE webhook signature verification enabled");
}

if (isOllamaConfigured()) {
  fastify.log.info(
    {
      status: "ready",
      baseUrl: ollamaBaseUrl,
      model: ollamaModel,
    },
    "LLM configured",
  );
} else {
  fastify.log.warn(
    { status: "disabled", reason: "OLLAMA_BASE_URL is not set" },
    "LLM not configured",
  );
}

if (isAdminAuthEnabled(adminApiKey)) {
  fastify.log.info("Admin API key protection enabled for /api/* routes");
} else {
  fastify.log.warn(
    "ADMIN_API_KEY is not set; /api/* routes are unauthenticated",
  );
}

fastify.addHook("onRequest", async (request, reply) => {
  if (!request.url.startsWith("/api/")) {
    return;
  }

  if (!authorizeAdminRequest(request, reply, adminApiKey)) {
    return;
  }
});

fastify.addContentTypeParser(
  "application/json",
  { parseAs: "string" },
  (request, body, done) => {
    request.rawBody = body;

    try {
      done(null, JSON.parse(body));
    } catch (error) {
      done(error);
    }
  },
);

fastify.get("/health", async () => ({ status: "ok" }));

registerOcrRoutes(fastify, { imageDir, ocrLanguages });
registerLlmRoutes(fastify);

fastify.post("/webhook", async (request, reply) => {
  const signature = request.headers["x-line-signature"];

  if (!verifySignature(request.rawBody ?? "", signature, channelSecret)) {
    if (!channelSecret) {
      fastify.log.error("LINE_CHANNEL_SECRET is not set; rejecting webhook");
      return reply.code(503).send({ error: "Webhook verification is not configured" });
    }

    fastify.log.warn(
      { hasSignature: Boolean(signature) },
      "Rejected webhook with invalid LINE signature",
    );
    return reply.code(401).send({ error: "Invalid LINE signature" });
  }

  const { events = [] } = request.body ?? {};
  const inboundMessages = groupMessageEvents(events);

  reply.code(200).send({ received: true });

  for (const message of inboundMessages) {
    handleInboundMessage(message, {
      accessToken: channelAccessToken,
      imageDir,
      ocrLanguages,
      log: fastify.log,
    }).catch((error) => {
      fastify.log.error({ err: error, userId: message.userId }, "Inbound handler failed");
    });
  }
});

await initOcr();

const port = Number(process.env.PORT) || 3000;
const host = process.env.HOST || "0.0.0.0";

try {
  await fastify.listen({ port, host });
} catch (error) {
  fastify.log.error(error);
  process.exit(1);
}
