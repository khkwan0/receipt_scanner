import crypto from "node:crypto";

const LINE_CONTENT_BASE = "https://api-data.line.me/v2/bot/message";
const LINE_REPLY_URL = "https://api.line.me/v2/bot/message/reply";
const LINE_PUSH_URL = "https://api.line.me/v2/bot/message/push";
const LINE_TEXT_LIMIT = 5000;

function getLineRecipient(source) {
  if (!source) {
    return null;
  }

  if (source.type === "user") {
    return source.userId ?? null;
  }

  if (source.type === "group") {
    return source.groupId ?? null;
  }

  if (source.type === "room") {
    return source.roomId ?? null;
  }

  return null;
}

function splitLineText(text) {
  if (text.length <= LINE_TEXT_LIMIT) {
    return [text];
  }

  const chunks = [];

  for (let index = 0; index < text.length; index += LINE_TEXT_LIMIT) {
    chunks.push(text.slice(index, index + LINE_TEXT_LIMIT));
  }

  return chunks;
}

async function sendLineMessages(url, body, accessToken) {
  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const errorBody = await response.text();
    throw new Error(`LINE Messaging API error: ${response.status} ${errorBody}`);
  }
}

export async function replyWithText({ replyToken, text, accessToken }) {
  const messages = splitLineText(text).map((chunk) => ({
    type: "text",
    text: chunk,
  }));

  await sendLineMessages(
    LINE_REPLY_URL,
    {
      replyToken,
      messages,
    },
    accessToken,
  );
}

export async function pushTextMessage({ source, text, accessToken }) {
  const to = getLineRecipient(source);

  if (!to) {
    throw new Error("Unable to determine LINE message recipient");
  }

  const messages = splitLineText(text).map((chunk) => ({
    type: "text",
    text: chunk,
  }));

  await sendLineMessages(
    LINE_PUSH_URL,
    {
      to,
      messages,
    },
    accessToken,
  );
}

export function verifySignature(rawBody, signature, channelSecret) {
  if (!channelSecret) {
    return false;
  }

  if (!signature) {
    return false;
  }

  const digest = crypto
    .createHmac("sha256", channelSecret)
    .update(rawBody)
    .digest("base64");

  const expected = Buffer.from(digest);
  const received = Buffer.from(signature);

  if (expected.length !== received.length) {
    return false;
  }

  return crypto.timingSafeEqual(expected, received);
}

export function groupMessageEvents(events) {
  const groups = new Map();

  for (const event of events) {
    if (event.type !== "message") {
      continue;
    }

    const { message } = event;
    if (message.type !== "text" && message.type !== "image") {
      continue;
    }

    const userKey =
      event.source?.userId ??
      event.source?.groupId ??
      event.source?.roomId ??
      "unknown";

    if (!groups.has(userKey)) {
      groups.set(userKey, {
        userId: event.source?.userId ?? null,
        source: event.source,
        replyToken: event.replyToken,
        textParts: [],
        images: [],
      });
    }

    const group = groups.get(userKey);
    group.replyToken = event.replyToken;

    if (message.type === "text") {
      group.textParts.push(message.text);
      continue;
    }

    group.images.push({
      messageId: message.id,
      imageSetId: message.imageSet?.id ?? null,
      imageSetIndex: message.imageSet?.index ?? null,
      imageSetTotal: message.imageSet?.total ?? null,
    });
  }

  return [...groups.values()].map((group) => ({
    userId: group.userId,
    source: group.source,
    replyToken: group.replyToken,
    text: group.textParts.join("\n").trim() || null,
    images: group.images,
  }));
}

export async function downloadMessageContent(messageId, accessToken) {
  const response = await fetch(`${LINE_CONTENT_BASE}/${messageId}/content`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!response.ok) {
    throw new Error(
      `Failed to download LINE message ${messageId}: ${response.status}`,
    );
  }

  const buffer = Buffer.from(await response.arrayBuffer());
  const contentType =
    response.headers.get("content-type") ?? "application/octet-stream";

  return { buffer, contentType };
}
