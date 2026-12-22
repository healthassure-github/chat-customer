import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import { initializeApp } from "firebase/app";
import { getAuth, connectAuthEmulator } from "firebase/auth";
import { getFirestore, connectFirestoreEmulator } from "firebase/firestore";
import { getDatabase, connectDatabaseEmulator } from "firebase/database";
import { CustomerChat } from "@ha/chat-customer";
import "@ha/chat-customer/styles.css";

if (location.origin !== "http://127.0.0.1:5194") throw new Error("Only run this fixture on loopback");
const projectId = "demo-chat-package-smoke";
const config = {
  projectId, apiKey: "demo-config-key", appId: "smoke-app",
  authDomain: projectId + ".firebaseapp.com",
  databaseURL: "https://" + projectId + "-default-rtdb.firebaseio.com",
  storageBucket: projectId + ".appspot.com",
};
const app = initializeApp(config, "ha-chat-customer-" + projectId + "-smoke-app");
connectAuthEmulator(getAuth(app), "http://127.0.0.1:19099", { disableWarnings: true });
connectFirestoreEmulator(getFirestore(app), "127.0.0.1", 18181);
connectDatabaseEmulator(getDatabase(app, config.databaseURL), "127.0.0.1", 19001);

function App() {
  const [id, setId] = useState("");
  const [fixtureStatus, setFixtureStatus] = useState("");
  async function fixture(action) {
    const r = await fetch("/fixture/" + action, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }),
    });
    const result = await r.json();
    setFixtureStatus(r.ok ? result.message : "Fixture error: " + result.error);
  }
  return <>
    <p>Fixture conversation: <output>{id || "none"}</output></p>
    <button disabled={!id} onClick={() => fixture("reply")}>Fixture agent reply</button>
    <button disabled={!id} onClick={() => fixture("close")}>Fixture agent close</button>
    <button disabled={!id} onClick={() => fixture("remove")}>Fixture remove without closure</button>
    <p aria-live="polite">{fixtureStatus}</p>
    <section style={{height:"70vh"}}>
      <CustomerChat apiBaseUrl={location.origin + "/test-api"} firebaseConfig={config}
        onConversationIdChange={setId} />
    </section>
  </>;
}
createRoot(document.getElementById("root")).render(<App />);
