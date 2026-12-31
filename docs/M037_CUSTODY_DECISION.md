# M03.7 — Operational custody proposal (not approved for file use)

The existing Drive root now contains an empty Confidential Documents tree. No files may be placed there manually. The hospital folders are for encrypted objects only; both doctor folders are reserved. The database custody prohibition remains in force. Declared fingerprints are not stored files.

## Decision requested

Accept EMS-enforced retention and holds, **not** provider immutability. Drive administrators can see folder names, object sizes and timestamps, change permissions and delete objects. Drive cannot be the only recovery copy for protected records. If this residual risk is unacceptable, keep file operations disabled.

## Conditions before enabling file operations

1. Owner designates a recovery administrator and independent key custodian. Provision a new random 32-byte custody key in production server secrets only, never in Drive, client settings, Git, or MFA configuration. Keep independently secured offline key recovery material. Retain old key versions until every dependent object is accounted for. Record a witnessed recovery before activation.
2. Resolve the approved folders by pinned identity, ancestry and permissions, not name alone. Reject broad grants, unexpected members, moves or ambiguous ownership. EMS checks session, operation, scope, classification and protection on every request. Do not grant employee Drive access.
3. Reserve a unique operation and immutable version in EMS. Use opaque object names mapped to immutable references and versions in EMS. Authenticate the binding and verify both ciphertext and decrypted SHA-256 by reading back the stored object. No completion receipt until verification and audit commit. Reconcile uncertain outcomes by reserved ID, never blind retry or automatic deletion.
4. Require separate, Owner-controlled offline storage already available at no extra cost. Owner initiates encrypted exports including the binding manifest and all historical versions, with keys held separately. Verify the independent copy before treating a protected version as recoverable. No automatic backups. Preserve every held version indefinitely; no hold release or deletion in EMS.
5. Assign daily review of object inventory, access changes and missing objects. On incident, suspend affected operations, preserve audit evidence, notify Owner immediately, request Drive restoration the same day and use the independent copy if necessary. Verify authentication, identity and both hashes before resuming. Record restoration as a new audit event, never rewrite a snapshot. Review access monthly and conduct Owner-led recovery exercises quarterly.

No new service, plan or quota increase is authorized. A second folder on the same drive is not an independent backup. A future reviewed forward-only migration, file-operation audit and explicit Owner approval are required before activation.