# Disaster recovery

State to protect: PostgreSQL, the object bucket and `ENCRYPTION_KEY`. Redis is disposable.

This is a proposal; no backup or restore has been set up or rehearsed. Enable point-in-time recovery, bucket versioning or object lock, and separate custody of the key. After a restore, start API and worker, check `/readyz`, verify a completed document through public verification, and review pending jobs and payments. Rehearse before launch and then regularly.
