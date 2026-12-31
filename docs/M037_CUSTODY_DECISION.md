# M03.7 — Owner-approved EMS Drive storage

## Storage acceptance — 31 December 2026

Owner reported successful completion of all eight manual storage stages (8/8) following `9e320a0c665814d314bce7fd04ff0a668ebb688b`, deployment `6b3649f6d2bb2eb97ac0e0d6`. Confidential storage acceptance is closed. Independent authorization checks remain outstanding; this is not an independent security assessment or acceptance of signing. Direct Drive access bypasses EMS; retention and legal holds are application-enforced only. No provider immutability, recovery, malware or signature verification guarantee.

## Formal acceptance — confidential document metadata workspace

On 31 December 2026 the Owner confirmed all eight manual checks passed (8/8). The metadata workspace is **accepted and closed** at commit `76d1d38f03fcaab8021b1d49e80fe073141305b2`, production deployment `6b36339cc16990295b61d39e`. This accepts the declared-fingerprint register and its metadata controls only, not file storage, retrieval, recovery or provider-enforced retention.

## Revised decision — 31 December 2026

The Owner authorizes the existing Drive repository, service identity and ordinary Drive storage without additional application encryption, independent keys, subscriptions or backup prerequisites. The Owner manages membership. Direct Drive members with access can read, copy, change or delete files outside EMS. EMS permissions, activity logs, retention and holds apply only through EMS. No provider immutability, independent recovery or legal preservation guarantee is asserted.

Hospital files use the four pinned hospital categories beneath Confidential Documents; both doctor categories remain reserved. Each document folder combines hospital, agreement or partnership where applicable, and document references. Each version is a separate Drive object, never an overwrite. EMS verifies bytes at binding and retrieval, not continuously. Declared versions have no file binding. A PDF preview returns the authorized PDF to the browser for local rendering; this is not DRM.

Interrupted transfers can leave reserved objects in Drive. Retry with the same actor, metadata and bytes to reuse the reservation. Reconcile outstanding reservations against completed version bindings before any manual intervention. Do not delete held or retained versions. Stopping a browser request does not roll back a completed server transfer.

## Superseded proposal and original readiness findings (historical only)

The designated root and six dedicated subfolders under Confidential Documents were verified. Production did not list `WELMITY_CUSTODY_KEY_V1`. The MFA key is not a substitute. No independent recovery destination, separately secured key recovery material or witnessed restore was evidenced. EMS holds do not prevent provider-side deletion. Keep `welmity_network.agreement_custody` blocked and do not attach genuine files to synthetic records. Reassess only after the Owner supplies non-secret confirmation of the recovery arrangements and the independent server key is provisioned.

The existing Drive root now contains an empty Confidential Documents tree. No files may be placed there manually. The hospital folders are for encrypted objects only; both doctor folders are reserved. The database custody prohibition remains in force. Declared fingerprints are not stored files.

### Former decision request (superseded)

Accept EMS-enforced retention and holds, **not** provider immutability. Drive administrators can see folder names, object sizes and timestamps, change permissions and delete objects. Drive cannot be the only recovery copy for protected records. If this residual risk is unacceptable, keep file operations disabled.

### Former conditions (superseded)

1. Owner designates a recovery administrator and independent key custodian. Provision a new random 32-byte custody key in production server secrets only, never in Drive, client settings, Git, or MFA configuration. Keep independently secured offline key recovery material. Retain old key versions until every dependent object is accounted for. Record a witnessed recovery before activation.
2. Resolve the approved folders by pinned identity, ancestry and permissions, not name alone. Reject broad grants, unexpected members, moves or ambiguous ownership. EMS checks session, operation, scope, classification and protection on every request. Do not grant employee Drive access.
3. Reserve a unique operation and immutable version in EMS. Use opaque object names mapped to immutable references and versions in EMS. Authenticate the binding and verify both ciphertext and decrypted SHA-256 by reading back the stored object. No completion receipt until verification and audit commit. Reconcile uncertain outcomes by reserved ID, never blind retry or automatic deletion.
4. Require separate, Owner-controlled offline storage already available at no extra cost. Owner initiates encrypted exports including the binding manifest and all historical versions, with keys held separately. Verify the independent copy before treating a protected version as recoverable. No automatic backups. Preserve every held version indefinitely; no hold release or deletion in EMS.
5. Assign daily review of object inventory, access changes and missing objects. On incident, suspend affected operations, preserve audit evidence, notify Owner immediately, request Drive restoration the same day and use the independent copy if necessary. Verify authentication, identity and both hashes before resuming. Record restoration as a new audit event, never rewrite a snapshot. Review access monthly and conduct Owner-led recovery exercises quarterly.

No new service, plan or quota increase is authorized. A second folder on the same drive is not an independent backup. A future reviewed forward-only migration, file-operation audit and explicit Owner approval are required before activation.