# Storage

`STORAGE_DRIVER=local` writes to `STORAGE_DIR`, which API and worker must share; it is for development. `b2` uses Backblaze B2's S3-compatible API.

Uploads go to `temporary/` and are promoted only after checks. Completed files are at `documents/{org}/{document}/completed.pdf` and `certificate.pdf`. Download links last 5 to 10 minutes.

For B2: keep the bucket private, use a key limited to it, allow `PUT` and `GET` from the web origin in CORS, set `STORAGE_ORIGIN` on the web app for CSP, add a lifecycle rule for `temporary/`, and enable object lock or versioning to protect signed files.
