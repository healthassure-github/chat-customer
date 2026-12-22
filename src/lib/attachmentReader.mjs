const MAX_BYTES = 20 * 1024 * 1024;
const ID = /^[A-Za-z0-9_-]{1,150}$/;
const FILE = /^[A-Za-z0-9._-]{1,250}$/;
const MEDIA = /^(?:(?:image|audio)\/[a-z0-9][a-z0-9.+-]*|application\/pdf)$/;

function attachmentEndpoint(apiBaseUrl, conversationId, messageId, storagePath) {
  const parts = typeof storagePath === "string" ? storagePath.split("/") : [];
  const [prefix, storedConversation, storedMessage, fileName] = parts;
  if (
    parts.length !== 4 || prefix !== "attachments" ||
    typeof conversationId !== "string" || !ID.test(conversationId) ||
    typeof messageId !== "string" || !ID.test(messageId) ||
    storedConversation !== conversationId || storedMessage !== messageId ||
    !FILE.test(fileName) || fileName === "." || fileName === ".."
  ) {
    throw new Error("This attachment has no supported storage path.");
  }
  const base = String(apiBaseUrl || "").trim().replace(/\/+$/, "");
  const url = new URL(base, globalThis.location?.origin);
  if (
    (url.protocol !== "https:" &&
      !(url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))) ||
    url.username || url.password || url.search || url.hash || !base
  ) {
    throw new Error("The attachment service is not configured.");
  }

  const segments = [conversationId, messageId, fileName].map(encodeURIComponent);
  url.pathname = `${url.pathname.replace(/\/+$/, "")}/conversations/${segments[0]}/messages/${segments[1]}/attachments/${segments[2]}`;
  return url.href;
}

export async function readChatAttachment({
  apiBaseUrl, authUser, conversationId, messageId, storagePath, signal,
}) {
  const endpoint = attachmentEndpoint(apiBaseUrl, conversationId, messageId, storagePath);
  signal?.throwIfAborted();
  const token = await authUser?.getIdToken();
  signal?.throwIfAborted();
  if (!token) throw new Error("Reconnect to chat to open this attachment.");
  const response = await fetch(endpoint, {
    headers: { Authorization: `Bearer ${token}` },
    signal,
    credentials: "omit",
    cache: "no-store",
    redirect: "error",
    referrerPolicy: "no-referrer",
  });
  if (!response.ok) {
    if (response.status === 401) throw new Error("Reconnect to chat to open this attachment.");
    if (response.status === 403) throw new Error("You do not have access to this attachment.");
    throw new Error("This attachment is unavailable.");
  }

  const type = (response.headers.get("Content-Type") || "").split(";")[0].trim().toLowerCase();
  const length = Number(response.headers.get("Content-Length"));
  if (!MEDIA.test(type) || length >= MAX_BYTES) {
    await response.body?.cancel();
    throw new Error("This attachment format or size is not supported.");
  }
  const blob = await response.blob();
  if (blob.size >= MAX_BYTES) throw new Error("This attachment is too large.");
  return { blob, type };
}
