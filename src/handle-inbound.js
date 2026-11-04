import { downloadMessageContent, pushTextMessage } from "./line.js";
import { saveImage } from "./save-image.js";
import { runOcr, saveOcrText } from "./ocr/index.js";
import {
  analyzeReceiptText,
  isOllamaConfigured,
  saveOllamaResponse,
} from "./ollama.js";

function languageHintsFromTesseractLanguages(languages) {
  return languages.split("+").map((lang) => {
    if (lang === "eng") {
      return "en";
    }

    if (lang === "tha") {
      return "th";
    }

    return lang;
  });
}

async function sendOcrToOllama({
  userId,
  userText,
  savedImages,
  log,
}) {
  const ocrTexts = savedImages.map((image) => image.ocrText).filter(Boolean);

  if (!ocrTexts.length) {
    return null;
  }

  if (!isOllamaConfigured()) {
    log.warn(
      { status: "skipped", reason: "OLLAMA_BASE_URL is not set" },
      "LLM analysis skipped",
    );
    return null;
  }

  log.info(
    {
      status: "queued",
      userId,
      imageCount: savedImages.length,
      hasUserText: Boolean(userText),
    },
    "LLM analysis queued",
  );

  const { model, data, durationMs } = await analyzeReceiptText({
    userText,
    ocrTexts,
    log,
  });

  const basePath = savedImages[0]?.filePath ?? "/app/data/images/receipt";
  const outputPath = await saveOllamaResponse(basePath, data);

  log.info(
    {
      status: "saved",
      model,
      durationMs,
      outputPath,
      receipt: data,
    },
    "LLM analysis saved",
  );

  return {
    model,
    outputPath,
    data,
    durationMs,
  };
}

export async function handleInboundMessage(
  message,
  { accessToken, imageDir, ocrLanguages, log },
) {
  const savedImages = [];

  if (message.text) {
    log.info(
      {
        userId: message.userId,
        body: message.text,
      },
      "LINE text message",
    );
  }

  if (message.images.length > 0) {
    if (!accessToken) {
      log.warn("LINE_CHANNEL_ACCESS_TOKEN is not set; skipping image download");
    } else {
      for (const image of message.images) {
        try {
          const content = await downloadMessageContent(
            image.messageId,
            accessToken,
          );
          const filePath = await saveImage({
            buffer: content.buffer,
            contentType: content.contentType,
            messageId: image.messageId,
            userId: message.userId,
            imageDir,
          });

          const { provider, text: ocrText } = await runOcr(filePath, {
            languages: ocrLanguages,
            languageHints: languageHintsFromTesseractLanguages(ocrLanguages),
          });
          const textPath = await saveOcrText(filePath, ocrText);

          savedImages.push({
            messageId: image.messageId,
            filePath,
            textPath,
            contentType: content.contentType,
            ocrProvider: provider,
            ocrText,
          });

          log.info(
            {
              userId: message.userId,
              messageId: image.messageId,
              filePath,
              textPath,
              ocrProvider: provider,
              ocrText,
            },
            "LINE image saved and OCR completed",
          );
        } catch (error) {
          log.error(
            { err: error, messageId: image.messageId },
            "Failed to process LINE image",
          );
        }
      }
    }
  }

  let ollamaResult = null;

  if (savedImages.length > 0) {
    try {
      ollamaResult = await sendOcrToOllama({
        userId: message.userId,
        userText: message.text,
        savedImages,
        log,
      });

      if (ollamaResult?.data) {
        if (!accessToken) {
          log.warn("LINE_CHANNEL_ACCESS_TOKEN is not set; skipping LINE reply");
        } else {
          try {
            const jsonText = JSON.stringify(ollamaResult.data, null, 2);
            await pushTextMessage({
              source: message.source,
              text: jsonText,
              accessToken,
            });

            log.info(
              {
                status: "sent",
                userId: message.userId,
                model: ollamaResult.model,
                durationMs: ollamaResult.durationMs,
                receipt: ollamaResult.data,
              },
              "Sent receipt JSON to LINE user",
            );
          } catch (error) {
            log.error(
              { err: error, userId: message.userId },
              "Failed to send receipt JSON to LINE user",
            );
          }
        }
      }
    } catch (error) {
      log.error(
        { status: "failed", err: error, userId: message.userId },
        "LLM analysis failed",
      );
    }
  }

  return {
    userId: message.userId,
    source: message.source,
    replyToken: message.replyToken,
    text: message.text,
    images: savedImages,
    ollama: ollamaResult,
  };
}
