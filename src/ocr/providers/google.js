import vision from "@google-cloud/vision";

export const name = "google";

let client;

function getClient() {
  if (!client) {
    client = new vision.ImageAnnotatorClient();
  }

  return client;
}

export function isConfigured() {
  return Boolean(process.env.GOOGLE_APPLICATION_CREDENTIALS);
}

export async function ocrImage(
  filePath,
  { languageHints = ["en", "th"] } = {},
) {
  const annotator = getClient();
  const [result] = await annotator.documentTextDetection({
    image: { source: { filename: filePath } },
    imageContext: { languageHints },
  });

  if (result.error?.message) {
    throw new Error(`Google Vision API error: ${result.error.message}`);
  }

  return result.fullTextAnnotation?.text?.trim() ?? "";
}
