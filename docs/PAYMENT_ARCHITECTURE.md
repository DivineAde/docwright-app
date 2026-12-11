# Payments

Paystack and Flutterwave sit behind one interface. Prices are decided only on the server (`modules/billing`, currently placeholders; annual is ten months).

Checkout creates a pending transaction and redirects. A webhook, a refresh from the billing page, or the sweep then asks the provider to verify. A plan is granted only if reference, amount, currency and email all match; a successful charge that does not match is marked failed and audited as `billing.payment_mismatch` for a person to resolve.

Monthly send limits: Free 5, Pro 100, Business unlimited; test mode 100. Renewal is a new checkout.

Before launch: run both providers with real test keys, register webhook URLs `/v1/webhook-providers/paystack` and `/v1/webhook-providers/flutterwave`, and set real prices.
