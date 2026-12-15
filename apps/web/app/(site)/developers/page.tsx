import Link from "next/link";
import { CtaBand } from "@/components/site/chrome";

export const metadata = { title: "API guide" };

const sections: [string, string, string][] = [
  ["Authentication", "Create a key under Developers. Test keys (dw_test_) only see test documents. Send it as a bearer token and keep it on your server.", `curl $API/v1/documents -H "Authorization: Bearer $DOCWRIGHT_KEY"`],
  ["Upload a document", "Create the record, upload the bytes to the signed URL, confirm, then poll until status is ready.", `ID=$(curl -s -X POST $API/v1/documents -H "$AUTH" -d '{"title":"NDA"}' | jq -r .id)
URL=$(curl -s -X POST $API/v1/documents/$ID/upload-url -H "$AUTH" | jq -r .url)
curl -X PUT "$URL" -H "Content-Type: application/pdf" --data-binary @nda.pdf
curl -X POST $API/v1/documents/$ID/confirm-upload -H "$AUTH"`],
  ["Send for signature", "Field positions are fractions of the page as displayed, measured from the top left.", `curl -X PUT $API/v1/documents/$ID/recipients -H "$AUTH" -d \\
  '{"recipients":[{"name":"Ada","email":"ada@example.com","role":"signer","signing_order":1}]}'
curl -X PUT $API/v1/documents/$ID/fields -H "$AUTH" -d \\
  '{"fields":[{"recipient_id":"...","type":"signature","page":1,"x":0.1,"y":0.8,"w":0.3,"h":0.05,"required":true}]}'
curl -X POST $API/v1/documents/$ID/send -H "$AUTH" -H "Idempotency-Key: send-$ID"`],
  ["Embed signing", "Your server creates a session for an allowed origin; the page mounts it.", `// server
POST /v1/embedded-sessions {"document_id":"...","recipient_id":"...","origin":"https://app.example.com"}

// browser
import { Docwright } from "@docwright/signing-sdk";
Docwright.create({ sessionToken, container: "#signing", baseUrl: "https://app.docwright.com",
  onComplete: ({ status }) => console.log(status) }).mount();`],
  ["Webhooks", "Each delivery is signed. Recompute the HMAC over “timestamp.body”, reject old timestamps, and ignore event IDs you have already handled.", `const [t, v1] = header.split(",").map((p) => p.split("=")[1]);
const expected = crypto.createHmac("sha256", secret).update(t + "." + rawBody).digest("hex");
const ok = Math.abs(Date.now() / 1000 - Number(t)) < 300 &&
  v1.length === expected.length && crypto.timingSafeEqual(Buffer.from(v1), Buffer.from(expected));`],
  ["Errors and limits", "Errors are RFC 9457 problem documents with a stable code and a request_id. Keys are limited to 300 requests a minute; over that you get 429.", `{ "status": 422, "code": "DOCUMENT_RECIPIENT_REQUIRED", "detail": "Add at least one required signer or approver.", "request_id": "req_..." }`],
];

export default function DeveloperGuide() {
  return (
    <>
    <div className="mx-auto max-w-3xl px-5 pb-16 pt-14">
      <h1 className="display text-[clamp(2.4rem,5vw,3.6rem)] font-medium leading-none">API guide</h1>
      <p className="mt-2 text-ink-soft">The full contract is contracts/openapi/docwright.yaml in the repository. <Link className="text-leaf underline" href="/login">Sign in</Link> to create a key.</p>
      {sections.map(([title, body, code]) => (
        <section key={title} className="mt-10">
          <h2 className="display text-2xl font-semibold">{title}</h2>
          <p className="mt-1">{body}</p>
          <pre tabIndex={0} className="mt-3 overflow-x-auto rounded-3xl border border-line bg-surface p-6 shadow-lift font-mono text-xs leading-relaxed">{code}</pre>
        </section>
      ))}
    </div>
    <CtaBand title="Build signing into your product" lead="Create a free account, make a test key, and send a test document in minutes." />
    </>
  );
}
