import { useEffect, useMemo, useState } from "react";
import { onIdTokenChanged, signOut } from "firebase/auth";
import CustomerConsole from "./components/CustomerConsole";
import { configureApiClient } from "./lib/api";
import { configureFirebase } from "./lib/firebase";
import { ToastProvider } from "./ui/ToastContext";

const normalizeApiBaseUrl = (value = "") => String(value || "").trim().replace(/\/$/, "");

export default function CustomerChat({
  apiBaseUrl = "",
  authenticatedAttachments = false,
  firebaseConfig = {},
  appointmentId = "",
  conversationId = "",
  customerId = "",
  getChatToken,
  authSessionKey = "",
  chatType = "",
  onConversationIdChange,
  className = ""
}) {
  return (
    <CustomerChatSession
      key={JSON.stringify([Boolean(getChatToken), customerId, authSessionKey, apiBaseUrl, firebaseConfig])}
      apiBaseUrl={apiBaseUrl}
      authenticatedAttachments={authenticatedAttachments}
      firebaseConfig={firebaseConfig}
      appointmentId={appointmentId}
      conversationId={conversationId}
      customerId={customerId}
      getChatToken={getChatToken}
      authSessionKey={authSessionKey}
      chatType={chatType}
      onConversationIdChange={onConversationIdChange}
      className={className}
    />
  );
}

function CustomerChatSession({
  apiBaseUrl, authenticatedAttachments, firebaseConfig, appointmentId, conversationId, customerId,
  getChatToken, authSessionKey, chatType, onConversationIdChange, className
}) {
  const [authUser, setAuthUser] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [sessionRole, setSessionRole] = useState(null);
  const [authError, setAuthError] = useState("");
  const [consoleRevision, setConsoleRevision] = useState(0);
  const signedIn = typeof getChatToken === "function";
  const mode = chatType || (appointmentId ? "doctor" : "support");
  const needsLogin = !signedIn && (mode === "doctor" || Boolean(customerId));

  const normalizedApiBaseUrl = normalizeApiBaseUrl(apiBaseUrl);
  useEffect(() => {
    configureApiClient(normalizedApiBaseUrl);
  }, [normalizedApiBaseUrl]);

  const firebaseConfigKey = useMemo(
    () => JSON.stringify(firebaseConfig || {}),
    [firebaseConfig]
  );
  const firebaseClients = useMemo(
    () => configureFirebase(firebaseConfig || {}),
    [firebaseConfigKey]
  );

  useEffect(() => {
    setAuthReady(false);
    const auth = firebaseClients.auth;
    if (!auth) {
      setAuthUser(null);
      setAuthReady(true);
      return undefined;
    }
    let disposed = false;
    let initial = true;
    let timer;
    let revision = 0;
    const unsubscribe = onIdTokenChanged(auth, async (user) => {
      const event = ++revision;
      clearTimeout(timer);
      if (initial) {
        initial = false;
        if (user && (signedIn || needsLogin || !user.uid.startsWith("guest_"))) {
          try {
            await signOut(auth);
          } catch {
            if (!disposed) setAuthError("Unable to restore the chat session.");
          }
          return;
        }
      }
      let claims;
      try {
        claims = user ? (await user.getIdTokenResult()).claims : null;
      } catch {
        claims = null;
      }
      if (disposed || event !== revision || auth.currentUser !== user) return;
      const expiry = claims?.host_session_expires_at;
      const valid = claims?.role === "customer" && (signedIn
        ? claims.guest !== true && Boolean(claims.host_user_id) &&
          (!customerId || user.uid === String(customerId)) &&
          Number.isSafeInteger(expiry) && expiry * 1000 > Date.now()
        : !needsLogin && claims.guest === true && /^guest_[a-f0-9]{32}$/.test(user.uid));
      if (user && !valid) {
        setAuthUser(null);
        setSessionRole(null);
        setAuthError("The chat session does not match the current account.");
        await signOut(auth).catch(() => {});
        return;
      }
      if (valid && signedIn) {
        timer = setTimeout(() => {
          if (disposed || auth.currentUser !== user) return;
          setAuthUser(null);
          setSessionRole(null);
          setAuthError("Your login session expired. Sign in again to reconnect.");
          setConsoleRevision((value) => value + 1);
          signOut(auth).catch(() => {});
        }, expiry * 1000 - Date.now());
      }
      setAuthUser(valid ? user : null);
      setSessionRole(valid ? "customer" : null);
      setAuthReady(true);
    });
    return () => {
      disposed = true;
      clearTimeout(timer);
      unsubscribe();
    };
  }, [firebaseClients.auth, signedIn, needsLogin, customerId]);

  const firebaseMissing = !firebaseClients.hasConfig;
  const apiMissing = !normalizedApiBaseUrl;

  if (firebaseMissing || apiMissing) {
    return (
      <div
        className={`ha-chat-customer-root flex w-full items-center gap-3 rounded-xl border border-slate-200 bg-slate-900 px-4 py-3 text-sm text-slate-100 ${className}`.trim()}
      >
        <strong>Setup required.</strong>
        <span>
          Pass valid <code className="rounded bg-white/10 px-1 py-0.5">apiBaseUrl</code>
          {" "}and <code className="rounded bg-white/10 px-1 py-0.5">firebaseConfig</code>.
        </span>
      </div>
    );
  }

  return (
    <ToastProvider>
      <div className={`ha-chat-customer-root h-full w-full ${className}`.trim()}>
        <CustomerConsole
          key={consoleRevision}
          authUser={authUser}
          attachmentApiBaseUrl={authenticatedAttachments === true ? normalizedApiBaseUrl : ""}
          authReady={authReady}
          authError={authError}
          sessionRole={sessionRole}
          setSessionRole={setSessionRole}
          conversationIdProp={conversationId || ""}
          chatType={mode}
          appointmentIdProp={appointmentId || ""}
          customerId={customerId || ""}
          getChatToken={getChatToken}
          authSessionKey={authSessionKey}
          onConversationIdChange={onConversationIdChange}
        />
      </div>
    </ToastProvider>
  );
}
