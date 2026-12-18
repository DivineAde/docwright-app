import Link from "next/link";
import { CodeBlock } from "@/components/site/code-block";
import { CtaBand, PageHero, h2 } from "@/components/site/chrome";

export const metadata = {
  title: "API documentation",
  description: "Authenticate, send documents for signature, embed signing and verify webhooks with the Docwright REST API.",
};

const toc = [
  ["overview", "Overview"],
  ["authentication", "Authentication"],
  ["quickstart", "Quickstart"],
  ["lifecycle", "Document lifecycle"],
  ["endpoints", "Endpoint reference"],
  ["idempotency", "Idempotency"],
  ["pagination", "Pagination"],
  ["errors", "Errors"],
  ["limits", "Rate limits"],
  ["webhooks", "Webhooks"],
  ["embedding", "Embedded signing"],
  ["test-mode", "Test mode"],
] as const;

const endpoints: { group: string; rows: [string, string, string][] }[] = [
  { group: "Documents", rows: [
    ["GET", "/documents", "List documents (filters: q, status, folder, cursor)"],
    ["POST", "/documents", "Create a document record"],
    ["GET", "/documents/stats", "Counts by status"],
    ["GET", "/documents/{id}", "Get a document"],
    ["PATCH", "/documents/{id}", "Update title, message or folder"],
    ["DELETE", "/documents/{id}", "Delete a draft or archive a closed document"],
    ["POST", "/documents/{id}/upload-url", "Short-lived URL to upload the PDF"],
    ["POST", "/documents/{id}/confirm-upload", "Confirm the upload and start processing"],
    ["PUT", "/documents/{id}/recipients", "Replace the recipients"],
    ["PUT", "/documents/{id}/fields", "Replace the signing fields"],
    ["POST", "/documents/{id}/send", "Send for signing"],
    ["POST", "/documents/{id}/resend", "Resend invitations"],
    ["POST", "/documents/{id}/void", "Void a sent document"],
    ["POST", "/documents/{id}/duplicate", "Copy the file into a new document"],
    ["GET", "/documents/{id}/download", "Short-lived download URL"],
    ["GET", "/documents/{id}/audit", "The audit trail"],
  ] },
  { group: "Templates", rows: [
    ["GET", "/templates", "List templates"],
    ["POST", "/templates", "Save a document as a template"],
    ["POST", "/templates/{id}/use", "Create a document from a template"],
    ["DELETE", "/templates/{id}", "Delete a template"],
  ] },
  { group: "Embedded signing and verification", rows: [
    ["POST", "/embedded-sessions", "Create a session for one recipient and one origin"],
    ["POST", "/verification/check", "Public integrity check by file hash (no key needed)"],
  ] },
  { group: "API keys and webhooks", rows: [
    ["GET", "/api-keys", "List keys"],
    ["POST", "/api-keys", "Create a key (the secret is shown once)"],
    ["DELETE", "/api-keys/{id}", "Revoke a key"],
    ["GET", "/webhooks", "List endpoints"],
    ["POST", "/webhooks", "Add an endpoint (url, events, livemode)"],
    ["DELETE", "/webhooks/{id}", "Remove an endpoint"],
    ["POST", "/webhooks/{id}/rotate-secret", "Rotate the signing secret"],
    ["POST", "/webhooks/{id}/test", "Send a ping event"],
    ["GET", "/webhooks/{id}/deliveries", "Delivery history"],
    ["POST", "/webhook-deliveries/{id}/retry", "Retry a delivery"],
  ] },
];

const errors: [string, string, string][] = [
  ["400", "INVALID_JSON", "The body is not valid JSON."],
  ["401", "API_KEY_INVALID", "The key is missing, revoked, expired or malformed."],
  ["402", "PLAN_LIMIT_REACHED", "The plan's monthly send limit is used up."],
  ["403", "ORGANIZATION_ACCESS_DENIED", "The key or user has no access to this organisation."],
  ["403", "EMBED_ORIGIN_NOT_ALLOWED", "The origin on an embedded session is not allowed."],
  ["409", "DOCUMENT_INVALID_STATE", "The action is not allowed in the document's current status."],
  ["409", "IDEMPOTENCY_IN_PROGRESS", "A request with this Idempotency-Key is still running."],
  ["413", "DOCUMENT_TOO_LARGE", "The file is over the size limit."],
  ["422", "VALIDATION_FAILED", "A field is missing or invalid."],
  ["422", "DOCUMENT_RECIPIENT_REQUIRED", "Add at least one required signer or approver."],
  ["422", "DOCUMENT_SIGNATURE_FIELD_REQUIRED", "Every signer needs a signature field."],
  ["422", "IDEMPOTENCY_KEY_REUSED", "This Idempotency-Key was used with a different request."],
];

const events = [
  "document.created", "document.updated", "document.sent", "document.viewed", "document.signed",
  "document.partially_signed", "document.completed", "document.declined", "document.voided",
  "document.expired", "document.failed", "recipient.added", "recipient.verified",
  "payment.succeeded", "payment.failed", "subscription.updated", "ping",
];

const statuses = ["draft", "upload_pending", "processing", "ready", "sent", "partially_signed", "completed", "declined", "voided", "expired", "failed", "archived"];

const method: Record<string, string> = {
  GET: "bg-[#e3f0ff] text-[#0b3d91] dark:bg-[#12306b] dark:text-[#cfe2ff]",
  POST: "bg-primary text-primary-foreground",
  PUT: "bg-[#fff0cf] text-[#6b4a00] dark:bg-[#4a3500] dark:text-[#ffe3a3]",
  PATCH: "bg-[#fff0cf] text-[#6b4a00] dark:bg-[#4a3500] dark:text-[#ffe3a3]",
  DELETE: "bg-[#ffe1e1] text-[#8a1c1c] dark:bg-[#5a1b1b] dark:text-[#ffd0d0]",
};

const Section = ({ id, title, children }: { id: string; title: string; children: React.ReactNode }) => (
  <section id={id} className="scroll-mt-24 border-t border-line pt-10 first:border-t-0 first:pt-0">
    <h2 className={`${h2} !text-[clamp(1.6rem,2.6vw,2.2rem)]`}>{title}</h2>
    <div className="mt-4 space-y-4 leading-relaxed text-ink-soft [&_code]:rounded-md [&_code]:bg-surface-2 [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-[0.85em] [&_code]:text-ink [&_strong]:text-ink">{children}</div>
  </section>
);

export default function DeveloperGuide() {
  return (
    <>
      <PageHero
        eyebrow="Developers"
        title="API documentation"
        lead="A REST API over JSON. Create a document, place the fields, send it, and hear back through signed webhooks or an embedded signing page."
      >
        <Link href="/register" className="rounded-full bg-primary px-6 py-3 font-medium text-primary-foreground shadow-lift">Get an API key</Link>
        <a href="#quickstart" className="rounded-full border border-line bg-surface px-6 py-3 font-medium">Jump to the quickstart</a>
      </PageHero>

      <div className="mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)] gap-10 px-5 pb-20 lg:grid-cols-[13rem_minmax(0,1fr)]">
        <nav aria-label="On this page" className="hidden lg:block">
          <ul className="sticky top-24 space-y-1 text-sm">
            {toc.map(([id, label]) => (
              <li key={id}><a href={`#${id}`} className="block rounded-full px-3 py-1.5 text-ink-soft hover:bg-surface-2 hover:text-ink">{label}</a></li>
            ))}
          </ul>
        </nav>

        <div className="min-w-0 space-y-12">
          <Section id="overview" title="Overview">
            <p>Every path starts with <code>/v1</code>. Requests and responses are JSON, timestamps are ISO 8601 in UTC, and every response carries an <code>X-Request-ID</code> header you can quote to support.</p>
            <CodeBlock title="Base URL" code={`Local development   http://localhost:8080/v1\nYour deployment     https://<your-api-host>/v1`} />
            <p>The machine-readable contract is <code>contracts/openapi/docwright.yaml</code> in the repository (OpenAPI 3.1). It is checked against the real routes in the test suite, so it does not drift. TypeScript types generated from it ship in <code>@docwright/api-client</code>.</p>
          </Section>

          <Section id="authentication" title="Authentication">
            <p>Create a key in the dashboard under <strong>Developers</strong>. The secret is shown once, so store it in your server&apos;s secret manager. Send it as a bearer token and never put it in browser code.</p>
            <CodeBlock title="curl" code={`curl "$API/v1/documents" \\\n  -H "Authorization: Bearer $DOCWRIGHT_KEY"`} />
            <p>Keys start with <code>dw_test_</code> or <code>dw_live_</code> and carry scopes. Grant only what the integration needs:</p>
            <CodeBlock title="Scopes" code={`documents:read   documents:write   documents:send\ntemplates:read   templates:write\nwebhooks:manage  audit:read`} />
            <p>Dashboard sessions use a cookie plus <code>X-Organization-ID</code> and <code>X-CSRF-Token</code> on writes. Signers use their own short-lived session. Neither applies to server-to-server calls with a key.</p>
          </Section>

          <Section id="quickstart" title="Quickstart">
            <p>Five calls take a PDF from nothing to sent. Set <code>API</code> to your base URL and <code>AUTH</code> to the header shown below.</p>
            <CodeBlock title="1. Create the record" code={`AUTH="Authorization: Bearer $DOCWRIGHT_KEY"\nJSON="Content-Type: application/json"\n\nID=$(curl -s -X POST $API/v1/documents -H "$AUTH" -H "$JSON" \\\n  -d '{"title":"Mutual NDA"}' | jq -r .id)`} />
            <CodeBlock title="2. Upload the PDF and confirm" code={`URL=$(curl -s -X POST $API/v1/documents/$ID/upload-url -H "$AUTH" | jq -r .url)\ncurl -X PUT "$URL" -H "Content-Type: application/pdf" --data-binary @nda.pdf\ncurl -X POST $API/v1/documents/$ID/confirm-upload -H "$AUTH"\n\n# poll until "status" is "ready"\ncurl -s $API/v1/documents/$ID -H "$AUTH" | jq -r .status`} />
            <p>The file goes straight to object storage. Browsers need the bucket&apos;s CORS rule to allow your origin; server-side uploads do not.</p>
            <CodeBlock title="3. Add the signer" code={`curl -X PUT $API/v1/documents/$ID/recipients -H "$AUTH" -H "$JSON" -d '{\n  "recipients": [\n    { "name": "Ada Lovelace", "email": "ada@example.com", "role": "signer", "signing_order": 1 }\n  ]\n}'`} />
            <CodeBlock title="4. Place a signature field" code={`curl -X PUT $API/v1/documents/$ID/fields -H "$AUTH" -H "$JSON" -d '{\n  "fields": [\n    { "recipient_id": "<id from step 3>", "type": "signature",\n      "page": 1, "x": 0.1, "y": 0.8, "w": 0.3, "h": 0.05, "required": true }\n  ]\n}'`} />
            <p>Positions are fractions of the page as displayed, measured from the top left, so <code>x: 0.1</code> is ten percent in from the left edge.</p>
            <CodeBlock title="5. Send it" code={`curl -X POST $API/v1/documents/$ID/send -H "$AUTH" \\\n  -H "Idempotency-Key: send-$ID"`} />
            <CodeBlock title="Node (fetch)" code={`const res = await fetch(\`\${API}/v1/documents/\${id}/send\`, {\n  method: "POST",\n  headers: { Authorization: \`Bearer \${process.env.DOCWRIGHT_KEY}\`, "Idempotency-Key": \`send-\${id}\` },\n});\nif (!res.ok) throw await res.json(); // a problem document, see Errors\nconst doc = await res.json();`} />
          </Section>

          <Section id="lifecycle" title="Document lifecycle">
            <p>A document moves through these statuses. Actions that do not fit the current status fail with <code>409 DOCUMENT_INVALID_STATE</code>.</p>
            <ul className="flex flex-wrap gap-2" aria-label="Document statuses">
              {statuses.map((s) => <li key={s} className="rounded-full border border-line bg-surface px-3 py-1 font-mono text-xs text-ink">{s}</li>)}
            </ul>
            <p>The usual path is <code>draft</code>, <code>upload_pending</code>, <code>processing</code>, <code>ready</code>, <code>sent</code>, then <code>partially_signed</code> and <code>completed</code>. A sent document can end as <code>declined</code>, <code>voided</code> or <code>expired</code>. Once complete, <code>GET /documents/{"{id}"}/download</code> returns a short-lived URL for the signed PDF and certificate, and <code>/audit</code> returns the hash-chained trail.</p>
          </Section>

          <Section id="endpoints" title="Endpoint reference">
            <p>Paths are relative to <code>/v1</code>. Parameters and response shapes are in the OpenAPI file.</p>
            {endpoints.map((g) => (
              <div key={g.group} className="overflow-hidden rounded-3xl border border-line bg-surface">
                <h3 className="border-b border-line px-5 py-3 text-sm font-semibold text-ink">{g.group}</h3>
                <ul className="divide-y divide-line">
                  {g.rows.map(([m, p, d]) => (
                    <li key={m + p} className="grid grid-cols-[4.2rem_minmax(0,1fr)] items-baseline gap-x-3 gap-y-1 px-5 py-2.5 text-sm sm:grid-cols-[4.2rem_minmax(0,17rem)_minmax(0,1fr)]">
                      <span className={`w-fit rounded-md px-2 py-0.5 text-center font-mono text-[0.7rem] font-semibold ${method[m]}`}>{m}</span>
                      <code className="break-all !bg-transparent !px-0 font-mono text-xs text-ink">{p}</code>
                      <span className="col-span-2 sm:col-span-1">{d}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </Section>

          <Section id="idempotency" title="Idempotency">
            <p>Send an <code>Idempotency-Key</code> header (up to 200 characters) on requests that create or send things. If a network error leaves you unsure, repeat the call with the same key: the first successful response is replayed instead of running again.</p>
            <p>Reusing a key with a different request fails with <code>422 IDEMPOTENCY_KEY_REUSED</code>. Repeating while the first call is still running gives <code>409 IDEMPOTENCY_IN_PROGRESS</code>. A key built from the document ID, such as <code>send-&lt;id&gt;</code>, is a good default.</p>
          </Section>

          <Section id="pagination" title="Pagination">
            <p>List endpoints return 25 items at a time using a cursor, not page numbers.</p>
            <CodeBlock title="Response" code={`{ "data": [ /* up to 25 documents */ ], "next_cursor": "<opaque string>" }`} />
            <p>Pass <code>next_cursor</code> back as <code>?cursor=</code> to get the next page. On the last page <code>next_cursor</code> is an empty string.</p>
          </Section>

          <Section id="errors" title="Errors">
            <p>Failures are <a className="text-leaf underline" href="https://www.rfc-editor.org/rfc/rfc9457" rel="noopener noreferrer">RFC 9457</a> problem documents. Branch on <code>code</code>, which is stable. <code>detail</code> is written for people and may change wording.</p>
            <CodeBlock title="422 response" code={`{\n  "status": 422,\n  "code": "DOCUMENT_RECIPIENT_REQUIRED",\n  "detail": "Add at least one required signer or approver.",\n  "request_id": "req_..."\n}`} />
            <div className="overflow-x-auto rounded-3xl border border-line bg-surface">
              <table className="w-full min-w-[34rem] text-left text-sm">
                <thead className="border-b border-line text-ink"><tr><th className="px-5 py-3">Status</th><th className="px-3 py-3">Code</th><th className="px-3 py-3">Meaning</th></tr></thead>
                <tbody className="divide-y divide-line">
                  {errors.map(([s, c, m]) => (
                    <tr key={c}><td className="px-5 py-2.5 font-mono text-xs">{s}</td><td className="px-3 py-2.5 font-mono text-xs text-ink">{c}</td><td className="px-3 py-2.5">{m}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p>This is the set you are most likely to meet, not every code. Handle unknown codes by status class.</p>
          </Section>

          <Section id="limits" title="Rate limits">
            <p>Each API key may make 300 requests a minute. Over that you receive <code>429</code>; wait and retry with backoff. Counting needs the API&apos;s Redis in production; a development server counts in memory.</p>
          </Section>

          <Section id="webhooks" title="Webhooks">
            <p>Add an endpoint with <code>POST /webhooks</code>, choose the events, and keep the signing secret it returns. Deliveries are <code>POST</code> requests with this envelope:</p>
            <CodeBlock title="Envelope" code={`{\n  "id": "<event uuid>",\n  "type": "document.completed",\n  "version": 1,\n  "created_at": "2026-01-01T12:00:00Z",\n  "organization_id": "...",\n  "livemode": true,\n  "resource": { "id": "<document id>" },\n  "data": { }\n}`} />
            <p>Each request has a <code>Docwright-Signature: t=&lt;unix&gt;,v1=&lt;hex&gt;</code> header. The value is an HMAC-SHA256 of <code>t + &quot;.&quot; + rawBody</code> using your endpoint secret. Verify against the raw bytes, compare in constant time, and reject timestamps older than five minutes.</p>
            <CodeBlock title="Node" code={`import crypto from "node:crypto";\n\nexport function verify(header, rawBody, secret) {\n  const parts = Object.fromEntries(header.split(",").map((p) => p.split("=")));\n  const expected = crypto.createHmac("sha256", secret)\n    .update(parts.t + "." + rawBody).digest("hex");\n  const fresh = Math.abs(Date.now() / 1000 - Number(parts.t)) < 300;\n  const a = Buffer.from(parts.v1 ?? "");\n  const b = Buffer.from(expected);\n  return fresh && a.length === b.length && crypto.timingSafeEqual(a, b);\n}`} />
            <p><strong>Delivery:</strong> up to 8 attempts with backoff and a 10 second timeout per attempt. Deliveries can repeat, so store each event <code>id</code> and ignore ones you have handled. Respond with any 2xx quickly and do the work afterwards. Private and loopback addresses are refused unless the server runs with <code>ALLOW_PRIVATE_WEBHOOKS</code> in development. Use <code>POST /webhooks/{"{id}"}/test</code> to send a <code>ping</code>, and the delivery history to see failures.</p>
            <ul className="flex flex-wrap gap-2" aria-label="Event types">
              {events.map((e) => <li key={e} className="rounded-full border border-line bg-surface px-3 py-1 font-mono text-xs text-ink">{e}</li>)}
            </ul>
            <p>Use <code>*</code> to receive all of them.</p>
          </Section>

          <Section id="embedding" title="Embedded signing">
            <p>Let people sign inside your own page. Your server creates a session for one recipient and one allowed origin; the browser mounts it. The browser never sees an API key.</p>
            <CodeBlock title="Server" code={`curl -X POST $API/v1/embedded-sessions -H "$AUTH" -H "$JSON" -d '{\n  "document_id": "...", "recipient_id": "...",\n  "origin": "https://app.example.com"\n}'\n# -> { "session_token": "...", "url": "...", "expires_at": "..." }`} />
            <CodeBlock title="Browser" code={`import { Docwright } from "@docwright/signing-sdk";\n\nconst signing = Docwright.create({\n  sessionToken,              // from your server\n  container: "#signing",\n  baseUrl: "https://<your-web-host>",\n  onComplete: ({ status }) => console.log(status), // "completed" | "declined"\n  onError: ({ message }) => console.error(message),\n});\nsigning.mount();`} />
            <p>The frame only posts messages to the origin the session was created for, and the SDK ignores messages from anywhere else. A React wrapper is in <code>packages/react</code>. Both packages live in this repository and are not published to npm.</p>
          </Section>

          <Section id="test-mode" title="Test mode">
            <p>Keys starting <code>dw_test_</code> only see test documents, and webhook endpoints can be created for test or live data separately. Build and verify your integration with a test key, then switch to a live key without changing any code.</p>
          </Section>
        </div>
      </div>

      <CtaBand title="Build signing into your product" lead="Create a free account, make a test key, and send a test document in minutes." />
    </>
  );
}
