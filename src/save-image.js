import fs from "node:fs/promises";
import path from "node:path";

const EXTENSIONS = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/gif": ".gif",
  "image/webp": ".webp",
};

export function extensionForContentType(contentType) {
  const base = contentType.split(";")[0].trim().toLowerCase();
  return EXTENSIONS[base] ?? ".bin";
}

export async function saveImage({ buffer, contentType, messageId, userId, imageDir }) {
  await fs.mkdir(imageDir, { recursive: true });

  const ext = extensionForContentType(contentType);
  const prefix = userId ?? "unknown";
  const filename = `${prefix}_${messageId}${ext}`;
  const filePath = path.join(imageDir, filename);

  await fs.writeFile(filePath, buffer);

  return filePath;
}
