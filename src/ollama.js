import fs from "node:fs/promises";
import {
  RECEIPT_RESPONSE_EXAMPLE,
  normalizeReceiptResponse,
} from "./receipt-schema.js";

const DEFAULT_PROMPT = `You are an accountant and bookkeeper. You receive OCR text extracted from a receipt.

Your job is to interpret the receipt and return exactly one JSON object in the required format below.

Extract as much information as possible from the receipt, including names, account numbers, transaction IDs, reference numbers, invoice numbers, tax IDs, phone numbers, addresses, and any other identifiers visible in the text.

Rules:
- Always return every field listed in the format below.
- If a field is missing or cannot be determined, set its value to null.
- Respond with valid JSON only. No markdown, no code fences, no explanation.
- Put extra details that do not fit a top-level field into "additional_fields" as key-value pairs.
- Dates should be YYYY-MM-DD when possible.
- Times should be HH:MM:SS when possible.
- Amounts must be numbers, not strings.
- "line_items" must always be an array. Use [] when there are no line items.
- "additional_fields" must always be an object. Use {} when there are no extra fields.
- Set "receipt_type" to classify the document:
  - "bank_transfer": bank transfer slips, mobile banking confirmations, wire/IBAN transfers, QR payment confirmations with sender/receiver account details and no retail line items
  - "credit_card": POS or card payment slips with a masked card number (e.g. ****1234), authorization code, or itemized retail purchases paid by card
  - "cash": cash receipts with no card or bank transfer identifiers
  - "other": document type is unclear or does not fit the above
- Keep "payment_method" as a human-readable detail (e.g. "Visa", "Mobile Banking / QR Code", "Cash") separate from "receipt_type".

Required format:
${RECEIPT_RESPONSE_EXAMPLE}`;

export function isOllamaConfigured() {
  return Boolean(process.env.OLLAMA_BASE_URL);
}

export function getConfig() {
  return {
    baseUrl: (process.env.OLLAMA_BASE_URL ?? "").replace(/\/$/, ""),
    model: process.env.OLLAMA_MODEL ?? "qwen3.5:4b",
    prompt: process.env.OLLAMA_PROMPT ?? DEFAULT_PROMPT,
    think: process.env.OLLAMA_THINK === "true",
    numPredict: Number(process.env.OLLAMA_NUM_PREDICT) || 1024,
  };
}

function buildLlmMetrics(responseData) {
  return {
    done: responseData.done ?? null,
    doneReason: responseData.done_reason ?? null,
    totalDurationMs: responseData.total_duration
      ? Math.round(responseData.total_duration / 1_000_000)
      : null,
    loadDurationMs: responseData.load_duration
      ? Math.round(responseData.load_duration / 1_000_000)
      : null,
    promptEvalCount: responseData.prompt_eval_count ?? null,
    evalCount: responseData.eval_count ?? null,
    evalDurationMs: responseData.eval_duration
      ? Math.round(responseData.eval_duration / 1_000_000)
      : null,
  };
}

function extractJsonCandidate(text) {
  const trimmed = text.trim();
  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (fencedMatch) {
    return fencedMatch[1].trim();
  }

  const objectMatch = trimmed.match(/\{[\s\S]*\}/);
  if (objectMatch) {
    return objectMatch[0];
  }

  return trimmed;
}

export function extractMessageText(message) {
  if (!message) {
    return { text: "", source: "none" };
  }

  const content = message.content?.trim() ?? "";
  if (content) {
    return { text: content, source: "content" };
  }

  const thinking = message.thinking?.trim() ?? "";
  if (thinking) {
    return { text: extractJsonCandidate(thinking), source: "thinking" };
  }

  return { text: "", source: "none" };
}

function buildUserMessage(userText, ocrTexts) {
  const parts = [];

  if (userText) {
    parts.push(`User message:\n${userText}`);
  }

  if (ocrTexts.length > 0) {
    parts.push(
      `Receipt OCR text:\n${ocrTexts.map((text, index) => `--- receipt ${index + 1} ---\n${text}`).join("\n\n")}`,
    );
  }

  return parts.join("\n\n");
}

export function parseJsonFromLlmResponse(content) {
  const trimmed = content.trim();
  const fencedMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);

  const candidate = fencedMatch ? fencedMatch[1].trim() : trimmed;
  return JSON.parse(candidate);
}

export async function analyzeReceiptText({
  userText = null,
  ocrTexts = [],
  log = null,
} = {}) {
  if (!isOllamaConfigured()) {
    throw new Error("OLLAMA_BASE_URL is not configured");
  }

  if (!ocrTexts.length && !userText) {
    throw new Error("No text available to send to Ollama");
  }

  const { baseUrl, model, prompt, think, numPredict } = getConfig();
  const userMessage = buildUserMessage(userText, ocrTexts);
  const startedAt = Date.now();

  log?.info(
    {
      status: "started",
      model,
      baseUrl,
      think,
      numPredict,
      receiptCount: ocrTexts.length,
      ocrCharCount: ocrTexts.join("\n").length,
      hasUserText: Boolean(userText),
      promptCharCount: prompt.length,
    },
    "LLM request started",
  );

  let response;

  try {
    response = await fetch(`${baseUrl}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: prompt },
          { role: "user", content: userMessage },
        ],
        format: "json",
        think,
        stream: false,
        options: {
          num_predict: numPredict,
        },
      }),
    });
  } catch (error) {
    log?.error(
      {
        status: "failed",
        model,
        baseUrl,
        durationMs: Date.now() - startedAt,
        err: error,
      },
      "LLM request failed",
    );
    throw error;
  }

  if (!response.ok) {
    const errorBody = await response.text();
    log?.error(
      {
        status: "failed",
        model,
        baseUrl,
        durationMs: Date.now() - startedAt,
        httpStatus: response.status,
        errorBody,
      },
      "LLM request returned error response",
    );
    throw new Error(`Ollama API error: ${response.status} ${errorBody}`);
  }

  const responseData = await response.json();
  const llmMetrics = buildLlmMetrics(responseData);
  const message = responseData.message ?? {};
  const { text: content, source: contentSource } = extractMessageText(message);
  const durationMs = Date.now() - startedAt;

  if (!content) {
    log?.error(
      {
        status: "failed",
        model,
        baseUrl,
        durationMs,
        llmMetrics,
        responseFields: {
          contentLength: message.content?.length ?? 0,
          thinkingLength: message.thinking?.length ?? 0,
          contentSource,
        },
      },
      "LLM returned empty response",
    );
    throw new Error(
      `Ollama returned an empty response (done_reason=${llmMetrics.doneReason ?? "unknown"})`,
    );
  }

  if (contentSource === "thinking") {
    log?.warn(
      {
        status: "fallback",
        model,
        thinkingLength: message.thinking?.length ?? 0,
        llmMetrics,
      },
      "LLM JSON extracted from thinking field; consider OLLAMA_THINK=false",
    );
  }

  let data;

  try {
    data = normalizeReceiptResponse(parseJsonFromLlmResponse(content));
  } catch (error) {
    log?.error(
      {
        status: "failed",
        model,
        baseUrl,
        durationMs,
        responseCharCount: content.length,
        rawResponsePreview: content.slice(0, 500),
        err: error,
      },
      "LLM returned invalid JSON",
    );
    throw new Error(`Ollama returned invalid JSON: ${error.message}`);
  }

  log?.info(
    {
      status: "completed",
      model,
      baseUrl,
      durationMs,
      contentSource,
      responseCharCount: content.length,
      llmMetrics,
      receipt: data,
    },
    "LLM request completed",
  );

  return {
    model,
    data,
    durationMs,
  };
}

export async function saveOllamaResponse(basePath, data) {
  const outputPath = `${basePath.replace(/\.[^.]+$/, "")}.ollama.json`;
  await fs.writeFile(outputPath, `${JSON.stringify(data, null, 2)}\n`, "utf8");
  return outputPath;
}
