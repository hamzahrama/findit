# Password recovery design

## Status

Design only. FindIt does not currently have a password-recovery endpoint or a configured email-delivery provider. Do not expose a reset token in an API response, log, or URL that can be observed by an intermediary. Do not present a reset flow as available until delivery is configured and tested.

## Proposed flow

1. A user submits an email address on the recovery form.
2. The API always returns the same generic response, whether or not the account exists, to prevent account enumeration.
3. For an existing account, the API generates a cryptographically random, single-use token; it stores only a hash with the user ID, creation time, and expiry.
4. A delivery adapter sends a short-lived reset link through the selected email provider. The raw token is never persisted or logged.
5. The reset form submits the token and a new password. The API hashes and verifies the token, changes the password, consumes the token atomically, and revokes existing refresh-token families.
6. Expired, consumed, and invalid tokens return the same user-safe error. Requests and token consumption are rate-limited and audited without recording the token.

## Release blockers

- Select and configure an email provider without committing credentials.
- Add token persistence and migration, endpoint DTO validation, and the delivery adapter.
- Test enumeration resistance, expiry, single use, concurrent reset attempts, password hashing, refresh-token revocation, and rate limits.
- Validate the end-to-end email link flow in a controlled environment before exposing the UI.
