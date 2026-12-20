## L11B supplementary plan · phases 8–15

1. Use the existing owner-bound live endpoint and the contact projection to select authorized fields across pages. Build contact files, reports and optional password envelopes in the browser. No hosted downloads.
2. Add a forward lifecycle migration after the contact-directory migration. Keep identity, consent, checkpoint, provider SID, dispatch and accounting anchors; restrict access to recycled content. Never cascade into another module.
3. Integrate the common dialog into the directory, profile and conversation. Test the actual controls and file bytes in the isolated Edge runner.
4. Run `node D:/welmity/scripts/qa/whatsapp-export-checks.mjs` and the sequential acceptance modes below. The contacts mode includes lifecycle checks and screenshots 14–20. Only synthetic disposable clones may simulate clearance or session age.

### Recovery boundaries

**L11B production policy — default deny.** Independent compliance approval is not established. Permanent deletion is unavailable without valid independent clearance for each item. Owner sign-in, recovery expiry and confirmation do not substitute for approval. Do not issue approvals, change grants, enable automatic retention or trash Drive files as part of this release. Archive, recoverable deletion, clearing and restoration follow their existing controls.

Deferred backlog: **WELMITY — Independent Compliance Clearance and Data Governance Workspace**. No approval workflow or new compliance role is delivered in L11B.

Only a newly stored inbound message can reopen a recycled conversation automatically. Existing admission and consent checks still apply: a replay or a new message from a known recipient with withdrawn consent does not reopen it. Reopening does not restore recycled history.

Recovery defaults to 30 days; changing it affects new deletions only. Expiry stops restoration, not mandatory retention. A fresh owner login (five minutes), exact confirmation, expiry and separate per-item policy clearance are required for the permanent action. The runtime cannot issue its own clearance. With no clearance, or with a hold, dispute, unresolved reconciliation or linked contact, keep data restricted. Record-specific compliance review must include external dependencies; this app cannot discover arbitrary matching identities in other systems. Withdraw existing grants with evidence first. Restoring never grants consent.

The permanent action removes eligible profile details only. Phone anchors, consent evidence and reconciliation records remain. Message scopes become restricted until the existing gated maintenance removal executes. Do not enable maintenance or physical Drive deletion in normal operation. External objects are not erased by this application. Backups, provider copies, recipient devices and files previously downloaded have independent lifetimes. Reapply restrictions after disaster recovery before allowing access. No guarantee of erasure from backups is made.

Browser limits: 100 selected IDs, 5,000 contacts, 2,000 messages, 100 rendered PDF pages, 50 files/24 MiB of attachments. Larger scopes must be narrowed; never treat a partial download as complete. PDF pages are rasterized with local system fonts. CSV uses a protective apostrophe for international numbers and formula-like text. Protected downloads use a WELMITY `.wlm` envelope, not an Office/ZIP password. Unlock locally in the export dialog; there is no password recovery.

# Local WhatsApp acceptance (L11B)

Run from the WELMITY checkout on Windows, using Node with native TypeScript and WebSocket support, Git, tar, and the local Docker Desktop named pipe. Start the existing `supabase_db_welmity-g11-local` container and prepare the empty `welmity_whatsapp_qa` fixture used by the guarded SQL runners. The container's PostgreSQL port must be published as `55322`; port `33172` must be unused; Edge uses an ephemeral loopback debugging port. Do not point the runner at a populated fixture or a remote engine.

Set `WA_QA_NODE_MODULES` to the installed project dependencies on the same Windows volume as `%TEMP%`. If the repository is on another volume, copy the existing dependency tree to a disposable directory on the temp volume; a cross-volume junction can break Next's webpack resolution. For browser checks, set `WA_QA_EDGE` to the installed local Edge executable. No dotenv file, provider account, or existing account credentials are needed.

```powershell
node scripts/qa/whatsapp-acceptance.mjs --contacts
node scripts/qa/whatsapp-acceptance.mjs --api-only
node scripts/qa/whatsapp-acceptance.mjs --limits-only
node scripts/qa/whatsapp-acceptance.mjs
node scripts/qa/whatsapp-acceptance.mjs --baseline
```

Run sequentially. Expect `CONTACTS_QA_COMPLETE`, `API_QA_COMPLETE`, `LIMITS_QA_COMPLETE`, `BROWSER_QA_COMPLETE`, and `BASELINE_QA_COMPLETE` respectively, a cleanup message, and an exit code of zero. A missing marker is not a pass. Each mode prints its temp artifact directory; browser modes write `screenshots/`. Logs and scratch copies should remain local. They can contain short-lived synthetic correlation values; don't publish raw logs or browser profiles.

The runner checks the empty fixture and local ports, then applies migrations to a randomly named clone and uses a separate short-lived login restricted to the existing runtime role. The only database adapter change is in an isolated source copy. All requests use actual application authentication against a generated local owner; the browser receives that login's HttpOnly cookie. The baseline is exported with `git archive`, not checked out in the working tree. The Node preload supplies synthetic provider responses and rejects other external fetches and non-loopback socket connections; browser DNS and background networking are restricted. Run on a development machine, preferably with external egress disabled as an additional precaution.
The contacts run exercises signed unknown capture, exact-number linking, duplicate races, authenticated owner and denied staff access, contact and consent history, chat conversion, mock Drive previews and downloads, navigation, scrolling and responsive screenshots. Its SQL assertions run only inside a guarded clone. The baseline is L11A.2 (b0625c11) against the forward L11B schema. No migrations are applied to the source fixture by the browser suite. Screenshots use synthetic records only. Do not share the parent directory: it contains a temporary application copy, generated mock credentials and browser state.
