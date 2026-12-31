# SENSE INTELLIGENCE account recovery setup

## Password storage

Passwords are never stored as readable text. The API stores a salted PBKDF2-HMAC-SHA256 password hash (600,000 iterations). The browser's password manager can offer to save login credentials because the login and password fields use the standard `username`, `current-password`, and `new-password` autocomplete hints.

The application's “Remember my email” option stores only the email address in browser storage. It does not store the password or authentication token.

## Brevo transactional email

Password recovery uses Brevo's transactional email API.

1. In Brevo, create an API key using **Restricted** access.
2. Set **Transactional email** permission to **All**. This is the only permission required for password reset messages.
3. Leave SMS, WhatsApp, campaigns, contacts, deals, conversations, ecommerce, loyalty, events, objects, account, webhooks, organization, wallet, and OAuth permissions at **None** unless a separately implemented feature explicitly needs them.
4. Verify the sender email address or sender domain in Brevo before sending.
5. In the Render backend service, configure:
   - `BREVO_API_KEY`: the generated secret key.
   - `EMAIL_FROM`: a sender identity that Brevo has verified, for example `SENSE INTELLIGENCE <verified-address@your-domain.example>`.
   - `FRONTEND_URL`: the exact public frontend origin, currently `https://sense-intelligence-web.onrender.com`.
6. Save the environment variables and redeploy/restart the backend service.

Do not put the Brevo key in frontend variables (anything prefixed with `VITE_`), source code, GitHub commits, screenshots, or chat messages.

## Recovery flow

- User submits their account email on “Forgot password?”.
- API creates a cryptographically random token, stores only its SHA-256 digest, and sends a 30-minute one-time link.
- User opens the link and chooses a new password (minimum 12 characters).
- API validates expiry and token digest, hashes the new password, and deletes the token.
- Failed email delivery removes the pending token and writes a safe diagnostic to backend logs.
- The request response intentionally does not reveal whether an email address belongs to an account.

## Troubleshooting

If no email arrives:
1. Check the backend Render logs for `Password reset email unavailable` or `Password reset email delivery failed`.
2. Check Brevo transactional email logs and sender verification status.
3. Confirm the restricted API key has **Transactional email → All** permission.
4. Confirm `EMAIL_FROM` exactly matches a verified Brevo sender.
5. Confirm `FRONTEND_URL` points to the deployed frontend and the backend has restarted after environment changes.
6. Check spam/junk folders.

A successful API response means the request was accepted by the application; it is not proof that Brevo delivered the message to the recipient's inbox.
