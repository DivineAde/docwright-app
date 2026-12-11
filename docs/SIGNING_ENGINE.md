# Signing engine

States: draft → upload_pending → processing → ready → sent → partially_signed → completed, with declined, voided, expired, failed and archived. Allowed transitions: `modules/documents/domain`.

Recipients with the same order act in parallel; the next order opens when every required signer or approver before it has finished. Copies never act. A sent document expires after 30 days unless a date was chosen.

Name, email and signing date are filled by the server. The signer's consent text, IP, user agent, authentication method and signature hash are recorded.

Finalisation locks the document, re-checks the original's SHA-256, verifies the audit chain, stamps fields, writes the signed PDF and a certificate, and records both hashes. It is safe to retry. Public verification accepts a verification ID, the hash of the signed PDF or certificate, or both.

Limits: PDF up to 25 MB and 200 pages. Encrypted files and files with active content are rejected. Embedded sessions last 30 minutes and only the registered origin may frame them.
