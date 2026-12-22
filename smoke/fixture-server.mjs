import assert from "node:assert/strict";
import { createServer } from "node:http";
import { generateKeyPairSync, sign, randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { extname, resolve } from "node:path";

const project = "demo-chat-package-smoke";
const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const user = "guest_" + randomBytes(16).toString("hex");
const issuer = "smoke-fixture@" + project + ".iam.gserviceaccount.com";
const conversations = new Set();
let failedFirstSend = false;
const container = "http://127.0.0.1:18181/v1/projects/" + project + "/databases/(default)/documents";
const identity = "http://127.0.0.1:19099/identitytoolkit.googleapis.com/v1/accounts:lookup?key=demo-config-key";
const headers = { "Content-Type": "application/json", Authorization: "Bearer owner" };
const sv = (stringValue) => ({ stringValue });
const tv = () => ({ timestampValue: new Date().toISOString() });
const messageFields = (sender, role, body) => ({
  sender_id: sv(sender), sender_role: sv(role), type: sv("text"), body: sv(body),
  created_at: tv(), updated_at: tv(),
});
const encode = (item) => Buffer.from(JSON.stringify(item)).toString("base64url");

async function store(path, fields, mask = []) {
  const u = new URL(container + "/" + path);
  for (const item of mask) u.searchParams.append("updateMask.fieldPaths", item);
  const r = await fetch(u, { method: "PATCH", headers, body: JSON.stringify({ fields }) });
  assert.equal(r.status, 200, "emulator write failed: " + (r.ok ? "" : await r.text()));
}
async function remove(path) {
  const r = await fetch(container + "/" + path, { method: "DELETE", headers });
  assert.ok(r.ok, "emulator delete failed");
  conversations.delete(path.split("/").at(-1));
}
const json = (res, status, object) => res.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(object));
const files = resolve("dist");
async function serve(req, res) {
  if (req.headers.host !== "127.0.0.1:5194") return json(res, 403, {});
  if (req.method === "POST" && req.headers.origin !== "http://127.0.0.1:5194") return json(res, 403, {});
  const p = new URL(req.url, "http://127.0.0.1:5194").pathname;
  if (req.method === "GET") {
    const filename = resolve(files, p === "/" ? "index.html" : "." + p);
    if (!filename.startsWith(files + "/")) return json(res, 404, {});
    const mime = {".html":"text/html", ".css":"text/css", ".js":"text/javascript"};
    if (p === "/favicon.ico") return res.writeHead(204).end();
    const data = await readFile(filename);
    return res.writeHead(200, { "Content-Type": mime[extname(filename)] || "text/plain",
      "Content-Security-Policy": "connect-src 'self' http://127.0.0.1:19099 http://127.0.0.1:18181 http://127.0.0.1:19001 ws://127.0.0.1:19001; frame-src 'self' http://127.0.0.1:19001" }).end(data);
  }
  if (req.method !== "POST") return json(res, 405, {});
  const raw = Buffer.concat(await Array.fromAsync(req)).toString("utf8");
  const data = JSON.parse(raw || "{}");
  if (p === "/test-api/auth/guest-token") {
    const iat = Math.floor(Date.now() / 1000);
    const input = encode({ alg: "RS256", typ: "JWT" }) + "." + encode({
      iss: issuer, sub: issuer, aud: "https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit",
      iat, exp: iat + 600, uid: user, claims: { role: "customer", guest: true },
    });
    return json(res, 200, { token: input + "." + sign("RSA-SHA256", Buffer.from(input), privateKey).toString("base64url"), uid: user });
  }
  if (p.startsWith("/test-api/")) {
    const idToken = req.headers.authorization?.replace(/^Bearer /, "");
    if (!idToken) return json(res, 401, { error: "Missing test session" });
    const r = await fetch(identity, { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idToken }) });
    if (!r.ok || (await r.json()).users?.[0]?.localId !== user) return json(res, 401, { error: "Invalid test session" });
    if (p === "/test-api/conversations/start") {
      assert.equal(data.type, "support");
      assert.equal(data.appointment_id, undefined);
      if (data.initial_message === "Synthetic failed draft" && !failedFirstSend) {
        failedFirstSend = true;
        return json(res, 503, { error: "Synthetic send failure" });
      }
      const id = randomBytes(10).toString("hex");
      await store("conversations/" + id, {
        type: sv("support"), customer_id: sv(user), status: sv("open"), created_at: tv(), last_message_at: tv(),
      });
      if (data.initial_message) await store("conversations/" + id + "/messages/initial", messageFields(user, "customer", data.initial_message));
      conversations.add(id);
      return json(res, 200, { conversationId: id });
    }
    if (/^\/test-api\/conversations\/[a-f0-9]{20}\/read$/.test(p)) return json(res, 200, {});
  }
  if (!conversations.has(data.id)) return json(res, 404, { error: "Unknown test conversation" });
  const path = "conversations/" + data.id;
  if (p === "/fixture/reply") {
    await store(path + "/messages/reply", messageFields("fixture-agent", "agent", "Synthetic agent reply"));
    return json(res, 200, { message: "Agent reply written" });
  }
  if (p === "/fixture/close") {
    await store(path, { status: sv("closed"), closed_at: tv() }, ["status", "closed_at"]);
    setTimeout(() => remove(path).catch((error) => console.error(error.message)), 1500);
    return json(res, 200, { message: "Conversation closed by fixture" });
  }
  if (p === "/fixture/remove") {
    await remove(path);
    return json(res, 200, { message: "Conversation removed without closure" });
  }
  return json(res, 404, {});
}
createServer((req, res) => serve(req, res).catch((e) => {
  console.error("Fixture failure", req.method, req.url, e.message);
  if (!res.headersSent) json(res, 500, { error: "Local fixture failed" });
})).listen(5194, "127.0.0.1", () => console.log("Smoke fixture on http://127.0.0.1:5194/"));
