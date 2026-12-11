# Authentication and authorisation

Passwords of 10 to 200 characters, Argon2id. Sessions last 14 days, stored hashed, individually revocable. Login is limited per IP and per email. Optional TOTP with recovery codes.

Roles: owner, admin, manager, member, viewer, billing_admin. The mapping to permissions is in `modules/permissions`. API keys carry a subset of scopes.

Signers have no account. An emailed link plus a six-digit code (five attempts), and an optional access code, give a one-hour session for one recipient.
