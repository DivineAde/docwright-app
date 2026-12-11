CREATE TABLE users (
  id uuid PRIMARY KEY, email text NOT NULL UNIQUE CHECK (email = lower(email)), name text NOT NULL,
  password_hash text NOT NULL, email_verified_at timestamptz, totp_secret_enc bytea, totp_enabled boolean NOT NULL DEFAULT false,
  totp_last_step bigint NOT NULL DEFAULT 0, created_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz);
CREATE TABLE recovery_codes (id uuid PRIMARY KEY, user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE, code_hash text NOT NULL, used_at timestamptz);
CREATE TABLE sessions (
  id uuid PRIMARY KEY, user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE, token_hash text NOT NULL UNIQUE, csrf_token text NOT NULL,
  ip text, user_agent text, created_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL, revoked_at timestamptz);
CREATE INDEX sessions_active ON sessions (user_id) WHERE revoked_at IS NULL;
CREATE TABLE auth_tokens (
  id uuid PRIMARY KEY, user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE, purpose text NOT NULL CHECK (purpose IN ('verify_email','reset_password')),
  token_hash text NOT NULL UNIQUE, expires_at timestamptz NOT NULL, used_at timestamptz);
CREATE TABLE login_events (id uuid PRIMARY KEY, user_id uuid REFERENCES users ON DELETE CASCADE, success boolean NOT NULL, ip text, user_agent text, created_at timestamptz NOT NULL DEFAULT now());

CREATE TABLE organizations (
  id uuid PRIMARY KEY, name text NOT NULL, brand_color text NOT NULL DEFAULT '#1F3FD1', plan text NOT NULL DEFAULT 'free',
  plan_expires_at timestamptz, allowed_embed_origins text[] NOT NULL DEFAULT '{}', created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE organization_members (
  organization_id uuid NOT NULL REFERENCES organizations ON DELETE CASCADE, user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('owner','admin','manager','member','viewer','billing_admin')), created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id, user_id));
CREATE UNIQUE INDEX one_owner_per_org ON organization_members (organization_id) WHERE role = 'owner';
CREATE TABLE organization_invitations (
  id uuid PRIMARY KEY, organization_id uuid NOT NULL REFERENCES organizations ON DELETE CASCADE, email text NOT NULL, role text NOT NULL,
  token_hash text NOT NULL UNIQUE, invited_by uuid NOT NULL REFERENCES users, expires_at timestamptz NOT NULL, accepted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now());

CREATE TABLE documents (
  id uuid PRIMARY KEY, organization_id uuid NOT NULL REFERENCES organizations ON DELETE CASCADE, created_by uuid REFERENCES users,
  livemode boolean NOT NULL DEFAULT true, title text NOT NULL, message text NOT NULL DEFAULT '', folder text NOT NULL DEFAULT '',
  status text NOT NULL CHECK (status IN ('draft','upload_pending','processing','ready','sent','partially_signed','completed','declined','voided','expired','failed','archived')),
  original_key text NOT NULL, completed_key text, certificate_key text, original_sha256 text, completed_sha256 text,
  size_bytes bigint NOT NULL DEFAULT 0, pages jsonb NOT NULL DEFAULT '[]', failure_reason text,
  verification_id text UNIQUE, expires_at timestamptz, reminder_days int NOT NULL DEFAULT 3,
  sent_at timestamptz, completed_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, id));
CREATE INDEX documents_org_list ON documents (organization_id, livemode, created_at DESC, id DESC);
CREATE INDEX documents_expiring ON documents (expires_at) WHERE status IN ('sent','partially_signed');

CREATE TABLE recipients (
  id uuid PRIMARY KEY, organization_id uuid NOT NULL, document_id uuid NOT NULL,
  name text NOT NULL, email text NOT NULL, role text NOT NULL CHECK (role IN ('signer','approver','cc')),
  signing_order int NOT NULL CHECK (signing_order BETWEEN 1 AND 100), required boolean NOT NULL DEFAULT true,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','notified','viewed','completed','declined')),
  access_code_hash text, decline_reason text, signature_method text, signature_png bytea, initials_png bytea, auth_method text, consent_text text,
  ip text, user_agent text, notified_at timestamptz, viewed_at timestamptz, completed_at timestamptz,
  FOREIGN KEY (organization_id, document_id) REFERENCES documents (organization_id, id) ON DELETE CASCADE,
  UNIQUE (document_id, email));
CREATE TABLE fields (
  id uuid PRIMARY KEY, organization_id uuid NOT NULL, document_id uuid NOT NULL, recipient_id uuid NOT NULL REFERENCES recipients ON DELETE CASCADE,
  type text NOT NULL, label text NOT NULL DEFAULT '', page int NOT NULL CHECK (page >= 1),
  x double precision NOT NULL, y double precision NOT NULL, w double precision NOT NULL, h double precision NOT NULL,
  required boolean NOT NULL DEFAULT true, options text[] NOT NULL DEFAULT '{}', value text,
  CHECK (x >= 0 AND y >= 0 AND w > 0 AND h > 0 AND x + w <= 1.000001 AND y + h <= 1.000001),
  FOREIGN KEY (organization_id, document_id) REFERENCES documents (organization_id, id) ON DELETE CASCADE);
CREATE INDEX fields_doc ON fields (document_id);

-- Signer access. Only hashes of tokens and codes are stored.
CREATE TABLE signing_links (
  token_hash text PRIMARY KEY, recipient_id uuid NOT NULL REFERENCES recipients ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('email','embedded','session')), auth_method text NOT NULL DEFAULT '', origin text NOT NULL DEFAULT '',
  expires_at timestamptz NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE signing_otps (
  recipient_id uuid PRIMARY KEY REFERENCES recipients ON DELETE CASCADE, code_hash text NOT NULL, attempts int NOT NULL DEFAULT 0,
  expires_at timestamptz NOT NULL);

CREATE TABLE audit_events (
  id uuid PRIMARY KEY, organization_id uuid NOT NULL, document_id uuid, seq bigint NOT NULL, action text NOT NULL,
  actor_type text NOT NULL, actor_id text NOT NULL, actor_label text NOT NULL DEFAULT '', ip text NOT NULL DEFAULT '', user_agent text NOT NULL DEFAULT '',
  metadata jsonb NOT NULL DEFAULT '{}', request_id text NOT NULL DEFAULT '', created_at timestamptz NOT NULL, prev_hash text NOT NULL, hash text NOT NULL);
CREATE UNIQUE INDEX audit_chain ON audit_events (organization_id, COALESCE(document_id, '00000000-0000-0000-0000-000000000000'::uuid), seq);
CREATE INDEX audit_certificate ON audit_events ((metadata->>'certificate_sha256')) WHERE metadata ? 'certificate_sha256';
CREATE FUNCTION audit_append_only() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'audit_events is append-only'; END $$;
CREATE TRIGGER audit_no_change BEFORE UPDATE OR DELETE ON audit_events FOR EACH ROW EXECUTE FUNCTION audit_append_only();
CREATE TRIGGER audit_no_truncate BEFORE TRUNCATE ON audit_events FOR EACH STATEMENT EXECUTE FUNCTION audit_append_only();

CREATE TABLE templates (
  id uuid PRIMARY KEY, organization_id uuid NOT NULL REFERENCES organizations ON DELETE CASCADE, name text NOT NULL,
  file_key text NOT NULL, sha256 text NOT NULL, size_bytes bigint NOT NULL, pages jsonb NOT NULL, roles jsonb NOT NULL, fields jsonb NOT NULL,
  created_by uuid REFERENCES users, created_at timestamptz NOT NULL DEFAULT now());

CREATE TABLE api_keys (
  id uuid PRIMARY KEY, organization_id uuid NOT NULL REFERENCES organizations ON DELETE CASCADE, name text NOT NULL, prefix text NOT NULL,
  key_hash text NOT NULL UNIQUE, livemode boolean NOT NULL, scopes text[] NOT NULL, created_by uuid REFERENCES users,
  expires_at timestamptz, revoked_at timestamptz, last_used_at timestamptz, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE idempotency_keys (
  organization_id uuid NOT NULL, key text NOT NULL, request_hash text NOT NULL, status int, response bytea,
  created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (organization_id, key));
CREATE TABLE webhook_endpoints (
  id uuid PRIMARY KEY, organization_id uuid NOT NULL REFERENCES organizations ON DELETE CASCADE, url text NOT NULL, events text[] NOT NULL,
  livemode boolean NOT NULL, secret_enc bytea NOT NULL, enabled boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE webhook_events (
  id uuid PRIMARY KEY, organization_id uuid NOT NULL REFERENCES organizations ON DELETE CASCADE, livemode boolean NOT NULL,
  type text NOT NULL, resource_id uuid, payload jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE webhook_deliveries (
  id uuid PRIMARY KEY, event_id uuid NOT NULL REFERENCES webhook_events ON DELETE CASCADE, endpoint_id uuid NOT NULL REFERENCES webhook_endpoints ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending', attempts int NOT NULL DEFAULT 0, response_code int, error text, updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (event_id, endpoint_id));

CREATE TABLE payment_transactions (
  id uuid PRIMARY KEY, organization_id uuid NOT NULL REFERENCES organizations ON DELETE CASCADE, provider text NOT NULL, reference text NOT NULL UNIQUE,
  plan text NOT NULL, interval text NOT NULL, amount_minor bigint NOT NULL CHECK (amount_minor > 0), currency char(3) NOT NULL,
  customer_email text NOT NULL, status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','succeeded','failed','refunded')),
  provider_tx_id text, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE payment_provider_events (
  provider text NOT NULL, event_key text NOT NULL, received_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (provider, event_key));
