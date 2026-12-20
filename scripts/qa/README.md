# Local WhatsApp acceptance (L11A.2)

Run from the WELMITY checkout on Windows, using Node with native TypeScript and WebSocket support, Git, tar, and the local Docker Desktop named pipe. Start the existing `supabase_db_welmity-g11-local` container and prepare the empty `welmity_whatsapp_qa` fixture used by the guarded SQL runners. The container's PostgreSQL port must be published as `55322`; ports `33172` and `33173` must be unused. Do not point the runner at a populated fixture or a remote engine.

Set `WA_QA_NODE_MODULES` to the installed project dependencies on the same Windows volume as `%TEMP%`. If the repository is on another volume, copy the existing dependency tree to a disposable directory on the temp volume; a cross-volume junction can break Next's webpack resolution. For browser checks, set `WA_QA_EDGE` to the installed local Edge executable. No dotenv file, provider account, or existing account credentials are needed.

```powershell
node scripts/qa/whatsapp-acceptance.mjs --api-only
node scripts/qa/whatsapp-acceptance.mjs --limits-only
node scripts/qa/whatsapp-acceptance.mjs
node scripts/qa/whatsapp-acceptance.mjs --baseline
```

Run sequentially. Expect `API_QA_COMPLETE`, `LIMITS_QA_COMPLETE`, `BROWSER_QA_COMPLETE`, and `BASELINE_QA_COMPLETE` respectively, a cleanup message, and an exit code of zero. A missing marker is not a pass. Each mode prints its temp artifact directory; browser modes write `screenshots/`. Logs and scratch copies should remain local. They can contain short-lived synthetic correlation values; don't publish raw logs or browser profiles.

The runner checks the empty fixture and local ports, then applies migrations to a randomly named clone and uses a separate short-lived login restricted to the existing runtime role. The only database adapter change is in an isolated source copy. All requests use actual application authentication against a generated local owner; the browser receives that login's HttpOnly cookie. The baseline is exported with `git archive`, not checked out in the working tree. The Node preload supplies synthetic provider responses and rejects other external fetches and non-loopback socket connections; browser DNS and background networking are restricted. Run on a development machine, preferably with external egress disabled as an additional precaution.