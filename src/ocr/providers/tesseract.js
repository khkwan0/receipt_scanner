import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export const name = "tesseract";

export async function ocrImage(filePath, { languages = "eng+tha" } = {}) {
  const { stdout } = await execFileAsync(
    "tesseract",
    [filePath, "stdout", "-l", languages],
    { encoding: "utf8", maxBuffer: 10 * 1024 * 1024 },
  );

  return stdout.trim();
}

export function isConfigured() {
  return true;
}
