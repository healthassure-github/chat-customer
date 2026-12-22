import { useEffect, useMemo, useRef, useState } from "react";
import { readChatAttachment } from "../lib/attachmentReader.mjs";

export default function PrivateAttachment({
  attachment, access, label, metaLabel, sizeLabel,
}) {
  const { apiBaseUrl, authUser, conversationId, messageId } = access;
  const storagePath = attachment.storage_path;
  const source = useMemo(() => ({
    apiBaseUrl, authUser, conversationId, messageId, storagePath,
  }), [apiBaseUrl, authUser, conversationId, messageId, storagePath]);
  const [state, setState] = useState(null);
  const pending = useRef(null);
  const result = state?.source === source ? state : null;

  useEffect(() => () => {
    const request = pending.current;
    if (request?.source !== source) return;
    request.controller.abort();
    if (request.url) URL.revokeObjectURL(request.url);
    pending.current = null;
  }, [source]);

  async function openAttachment() {
    if (pending.current?.source === source) return;
    const controller = new AbortController();
    const request = { source, controller, url: "" };
    pending.current = request;
    setState({ source, loading: true });
    try {
      const { blob, type } = await readChatAttachment({ ...source, signal: controller.signal });
      if (controller.signal.aborted) return;
      request.url = URL.createObjectURL(blob);
      setState({ source, url: request.url, type });
    } catch (error) {
      if (!controller.signal.aborted) {
        pending.current = null;
        setState({ source, error: error.message || "This attachment is unavailable." });
      }
    }
  }

  const { url, type, loading, error } = result || {};
  const canOpen = Boolean(authUser && conversationId && messageId && storagePath);
  return (
    <div className="flex flex-col gap-1">
      {url && type.startsWith("image/") && (
        <img
          src={url}
          alt={label}
          className="max-h-48 max-w-[240px] rounded-md border border-slate-200 object-cover"
        />
      )}
      {url && type.startsWith("audio/") && (
        <audio controls src={url} className="w-full max-w-[280px]" />
      )}
      {url && type === "application/pdf" && (
        <a
          href={url}
          download={label}
          className="text-xs font-semibold text-blue-600 hover:underline"
        >
          Download {label}
        </a>
      )}
      {!url && (
        <button
          type="button"
          onClick={openAttachment}
          disabled={!canOpen || loading}
          className="w-fit text-left text-xs font-semibold text-blue-600 hover:underline enabled:cursor-pointer disabled:text-slate-500"
        >
          {loading ? `Loading ${label}...` : `Open ${label}`}
        </button>
      )}
      <span className="text-3xs uppercase tracking-[0.2em] text-slate-400">
        {type === "application/pdf" ? sizeLabel || "Document" : metaLabel}
      </span>
      {!canOpen && <span className="text-xs text-slate-500">Attachment unavailable.</span>}
      {error && <span role="status" className="text-xs text-red-700">{error}</span>}
    </div>
  );
}
