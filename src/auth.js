import crypto from "node:crypto";

export function isAdminAuthEnabled(adminApiKey) {
  return Boolean(adminApiKey);
}

export function verifyAdminApiKey(providedKey, expectedKey) {
  if (!expectedKey) {
    return true;
  }

  if (!providedKey || typeof providedKey !== "string") {
    return false;
  }

  const provided = Buffer.from(providedKey);
  const expected = Buffer.from(expectedKey);

  if (provided.length !== expected.length) {
    return false;
  }

  return crypto.timingSafeEqual(provided, expected);
}

export function authorizeAdminRequest(request, reply, adminApiKey) {
  if (!isAdminAuthEnabled(adminApiKey)) {
    return true;
  }

  const providedKey = request.headers["x-api-key"];

  if (!verifyAdminApiKey(providedKey, adminApiKey)) {
    reply.code(401).send({ error: "Unauthorized" });
    return false;
  }

  return true;
}
