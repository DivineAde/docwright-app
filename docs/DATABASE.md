# Database

Schema: `backend/migrations`. Applied automatically when a process starts.

- Users: `users`, `recovery_codes`, `sessions`, `auth_tokens`, `login_events`
- Tenancy: `organizations`, `organization_members` (one owner enforced by index), `organization_invitations`
- Documents: `documents`, `recipients`, `fields`, `signing_links`, `signing_otps`, `templates`
- Evidence: `audit_events` (update, delete and truncate blocked by triggers)
- Developer: `api_keys`, `idempotency_keys`, `webhook_endpoints`, `webhook_events`, `webhook_deliveries`
- Billing: `payment_transactions`, `payment_provider_events`
- River's own tables

Field positions are fractions of the visible page (0 to 1, origin top left, crop box and rotation applied). Money is stored in minor units.
