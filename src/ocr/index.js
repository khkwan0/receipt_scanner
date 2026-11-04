import fs from "node:fs/promises";
import path from "node:path";
import * as google from "./providers/google.js";
import * as tesseract from "./providers/tesseract.js";

const providers = {
  tesseract,
  google,
};

const settingsPath =
  process.env.OCR_SETTINGS_PATH ?? "/app/data/ocr-settings.json";

let currentProvider = process.env.OCR_PROVIDER ?? "google";

async function loadSettings() {
  try {
    const raw = await fs.readFile(settingsPath, "utf8");
    const settings = JSON.parse(raw);

    if (settings.provider && providers[settings.provider]) {
      currentProvider = settings.provider;
    }
  } catch (error) {
    if (error.code !== "ENOENT") {
      throw error;
    }
  }
}

async function persistSettings() {
  await fs.mkdir(path.dirname(settingsPath), { recursive: true });
  await fs.writeFile(
    settingsPath,
    `${JSON.stringify({ provider: currentProvider }, null, 2)}\n`,
    "utf8",
  );
}

export async function initOcr() {
  await loadSettings();
}

export function listOcrProviders() {
  return Object.keys(providers);
}

export function getOcrProvider() {
  return currentProvider;
}

export function getProviderStatus() {
  return Object.fromEntries(
    Object.entries(providers).map(([name, provider]) => [
      name,
      { configured: provider.isConfigured() },
    ]),
  );
}

export async function setOcrProvider(provider) {
  if (!providers[provider]) {
    throw new Error(
      `Unknown OCR provider "${provider}". Available: ${listOcrProviders().join(", ")}`,
    );
  }

  if (provider === "google" && !google.isConfigured()) {
    throw new Error(
      "Google Vision is not configured. Set GOOGLE_APPLICATION_CREDENTIALS to your service account JSON path.",
    );
  }

  currentProvider = provider;
  await persistSettings();
  return currentProvider;
}

export async function runOcr(filePath, options = {}) {
  const providerName = options.provider ?? currentProvider;
  const provider = providers[providerName];

  if (!provider) {
    throw new Error(
      `Unknown OCR provider "${providerName}". Available: ${listOcrProviders().join(", ")}`,
    );
  }

  if (providerName === "google" && !google.isConfigured()) {
    throw new Error(
      "Google Vision is not configured. Set GOOGLE_APPLICATION_CREDENTIALS to your service account JSON path.",
    );
  }

  const text = await provider.ocrImage(filePath, {
    languages: options.languages,
    languageHints: options.languageHints,
  });

  return {
    provider: providerName,
    text,
  };
}

export async function saveOcrText(filePath, text) {
  const textPath = `${filePath.replace(/\.[^.]+$/, "")}.txt`;
  await fs.writeFile(textPath, `${text}\n`, "utf8");
  return textPath;
}

export function resolveImagePath(imageDir, filePath) {
  const resolved = path.resolve(imageDir, filePath);

  if (
    resolved !== path.resolve(imageDir) &&
    !resolved.startsWith(`${path.resolve(imageDir)}${path.sep}`)
  ) {
    throw new Error("Invalid file path");
  }

  return resolved;
}
