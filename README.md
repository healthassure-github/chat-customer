# @ha/chat-customer

Standalone customer chat package with bundled UI primitives and styles.

Included internally:
- `Card`
- `Badge`
- `Spacer`
- `ThemeToggleCompact`
- `ToastProvider`
- attachment + voice-note components

## Usage

```jsx
import { CustomerChat } from "@ha/chat-customer";
import "@ha/chat-customer/styles.css";

export default function ChatPage() {
  return (
    <CustomerChat
      apiBaseUrl="https://asia-south1-your-project.cloudfunctions.net/api"
      firebaseConfig={{
        apiKey: "...",
        authDomain: "...",
        projectId: "...",
        storageBucket: "...",
        messagingSenderId: "...",
        appId: "...",
        databaseURL: "...",
        firestoreDatabase: "(default)"
      }}
      appointmentId=""
      conversationId=""
      customerId=""
      onConversationIdChange={(id) => {
        console.log("conversation changed:", id);
      }}
    />
  );
}
```

`appointmentId` behavior:
- empty => support chat
- set => doctor/appointment chat

### Sign-in

Guest support connects automatically when `getChatToken`, `appointmentId`, and
`customerId` are omitted. Appointment chat and signed-in support use an async
`getChatToken` prop that returns a Firebase custom token string from the host's
authenticated chat exchange. For the HealthAssure exchange, send the host access
token as a bearer credential to `POST /auth/agent-token` with `{"role":"customer"}`
and return the response's `token`.

`customerId` is optional and checks the returned Firebase UID when present.
It does not authenticate the user. Set `authSessionKey` to a stable, non-secret
account/session identifier and change it when the active account or login
session changes. Remove the callback on logout. Keep the widget mounted once
per page, since the package shares Firebase and API clients.

### Authenticated attachments (opt-in)

Pass `authenticatedAttachments={true}` only when your configured chat API
supports authenticated attachment downloads, including archived messages.
When enabled, files open on request using the active Firebase chat session.
The widget does not fall back to legacy links when access is denied.
Keep the option off until the API and historical files have been verified.
A host Content Security Policy must allow the chat API in `connect-src`
and `blob:` in `img-src` and `media-src` for previews.

## Build

```bash
npm run build
```

Outputs:
- `dist/index.js`
- `dist/index.cjs`
- `dist/styles.css`

## Local tarball install

From this package directory:

```bash
npm run pack:local
```

In consumer project:

```bash
npm i /absolute/path/to/ha-chat-customer-0.1.0.tgz
```

## Install from GitHub

```bash
npm i github:healthassure-github/chat-customer#main
```

## Local toast smoke test

With Node.js 22+, Firebase CLI, and Java 21 installed, run this from the
package directory:

```bash
bash smoke/run.sh
```

The runner builds a tarball and installs it in a temporary React app. Open
`http://127.0.0.1:5194/` after the fixture starts. All chat traffic stays on
loopback against the `demo-chat-package-smoke` Firebase emulators. The fixture
does not use HealthAssure accounts, credentials, or patient data.

1. Send `Synthetic failed draft`. The fixture rejects the first attempt. Check
   that the failure toast and inline error appear and that the draft is intact.
   Send again without typing: the message should appear once, with no success
   toast.
2. Click **Fixture agent close**. Expect one "This chat has ended." toast,
   no Firestore assertion, and the option to start a new chat.
3. Let the toast disappear. Send a new message and check that **Fixture
   conversation** shows a different ID. Click **Fixture remove without
   closure**. The thread should clear with no "chat ended" toast.

Stop the runner with Ctrl-C. This is a widget smoke test, not a check of
production access rules or backend archiving.
