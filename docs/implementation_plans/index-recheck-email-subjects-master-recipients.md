# Plan: index re-check, neutral email wording + emoji subjects, master recipients

> Request (2026-11-25):
> 1. The "No index starts with dCreatedAt …" warning stays after the index was created. Fix it.
> 2. Remove hard-coded "WEBHOOK"-style keywords from the email templates (monitors are also used for things other than payment webhooks; the monitor name already says what it is).
> 3. Add a colour emoji per alert status to every email subject.
> 4. Recipients: an Active toggle with "at least one must stay active", and admins can switch a recipient between Normal and Master both ways.
>
> Status: **DONE** 2026-11-25. Answers: (1) remove the wording everywhere people read it: "Webhook monitors" became **Collection monitors** (URLs, collections and stored types unchanged); (2) "Payment gateway" became **Alias name**; (3) at least one active master recipient; (4) masters cannot be deleted, only deactivated; (5) an inactive master gets nothing; (6) subjects as in §3; alert types in the dashboard also show without the WEBHOOK/ENDPOINT prefix.

## 1. Index warning never refreshes (fix)

**Cause.** The index check runs only when a monitor is created, or edited with a different collection or timestamp key. The result is stored as `bHasDescIndexAtSave` and the detail page shows the stored value (`webhookMonitors.service.ts:145-147`, `webhookMonitors.view.ts:63`). Editing without changing the collection does not re-check, so an index created later is never seen.

**Fix (smallest).** In `webhookMonitors.service.ts` `update`: when the collection and key did not change, still call `sourceData.hasTimestampIndex(collection, key)` and store the result. If that one read fails (Source DB down), keep the stored value and save the rest of the edit; do not fail the save. When the collection or key changed, the existing full `inspect` stays.

- Effect: **Edit → Save** (no field change needed) clears the warning once the index exists.
- Cost: one `listIndexes` call per save. No new route, no change to the page, no DB field change.
- Not done: re-checking on every page view (a Source DB read per view) or a separate "Re-check" button.

## 2. Neutral wording in emails (remove "WEBHOOK"-type keywords)

Stored alert types (`eType`: `WEBHOOK_STALE`, `ENDPOINT_DOWN`, …) **do not change**: they are data, used by filters, dedupe keys and tests. Only the text people read in emails changes.

| Where | Today | Proposed |
|---|---|---|
| Subject (all templates) | `[APP] WEBHOOK_STALE – name` | `[APP] 🟠 Stale – name` (see §3) |
| `webhookStale.ts` heading | "No new webhook documents" | "No new documents" |
| `webhookNoData.ts` heading | "No usable webhook data" | "No usable data" |
| `endpointDown.ts` heading | "Endpoint is down" | "Down" |
| `monitorCheckError.ts` intro | "…cannot tell whether webhooks are arriving for this gateway." | "…cannot tell whether new documents are arriving." |
| `monitorError.ts` intro | "Webhook monitors cannot tell whether payments are flowing…" | "Monitors that read the source database cannot run while it is unreachable…" |
| Row label "Payment gateway" (stale, no data, check error) | "Payment gateway" | "Gateway" (see Q2) |
| Row labels "Server", "Endpoint URL" | | "Monitor", "URL" |

Unchanged: the `monitorUrl` route (`/webhook-monitors/…` is a real path), the monitor's own name and values, the dashboard UI (Q1).

## 3. Emoji subjects

New format (FR-A6 changes): `[<APP_NAME>] <emoji> <Status> – <monitor name>`. One table in `templates/layout.ts`, used by every template, replacing the raw type string:

| Alert type | Subject token |
|---|---|
| `WEBHOOK_STALE` | 🟠 Stale |
| `WEBHOOK_NO_DATA` | 🟡 No data |
| `ENDPOINT_DOWN` | 🔴 Down |
| `MONITOR_ERROR` (one monitor, TD-29) | 🟣 Error |
| `MONITOR_ERROR` (source DB outage, FR-A4a) | 🔴 Source DB unreachable |
| `RECOVERED` (monitor and source DB) | 🟢 Recovered |
| `TEST` | 🔵 Test |

Reminders keep the same subject (as today). Nodemailer encodes emoji in the header (RFC 2047); the sandbox outbox decoder already handles encoded words.

**Old alerts.** The subject is stored on the alert when it is created (FR-A1). PENDING/RETRYING/FAILED alerts created before the change keep and resend their old subject. No migration.

## 4. Recipients: Active for masters, Master ⇄ Normal

Today (FR-R3): masters are always active, cannot be deactivated, deleted or demoted; Normal → Master is allowed. `findAudience` sends to every master even if inactive.

Proposed rules (Q3–Q5 confirm them):

- An admin can change any recipient's **type** both ways and its **Active** flag, masters included.
- **Invariant**: at least **one active, non-deleted master** always exists. Demoting, deactivating or deleting the last one is refused with a clear error (`ERROR_CODE.MASTER_PROTECTED`, 409), like `assertNotLastAdmin` in `users.service.ts`.
- **Delivery**: an inactive master gets no email. "All alerts" = active normal + **active** masters; source outage = **active** masters only (`recipients.repository.ts` `findAudience`).
- Delete: a master can be deleted when it is not the last active one (Q4).
- Startup seed (`recipients.seed.ts`) is unchanged: it only creates a master when none exists, which the invariant prevents after first start.

Files: `recipients.service.ts` (replace the demote/delete blocks with `assertNotLastActiveMaster`, drop the forced `isActive: true` for masters), `recipients.repository.ts` (`countActiveMasters`, audience filter), `views/pages/recipients/form.ejs` (show Type and Active for masters too; option text no longer says "cannot be undone"), `recipients/list.ejs` (Delete button for masters when allowed), docs.

**Known limit**: two admins demoting the last two masters at the same moment can both pass the check (same as the existing last-admin rule). Acceptable for this app's size; a transaction would close it.

## 5. Tests and docs

| Area | Tests |
|---|---|
| §1 | Integration: monitor saved without index → warning; index created on the memory Source DB → Edit/Save without changes → no warning; Source DB down during save → save succeeds, flag unchanged |
| §2/§3 | `templates.test.ts`: every subject has its emoji + status, no `WEBHOOK`/`ENDPOINT`/`webhook` in any subject, heading or label; acceptance tests that assert subjects (02, 03, 04, 05, 06, 07, 14) and `alerts.service.test.ts`, `runtime.test.ts` updated to the new subjects |
| §4 | Service: demote/deactivate/delete last active master → 409; with two active masters → allowed; inactive master gets no alert (normal and outage audience); Normal → Master → Normal round trip; HTTP: viewer still 403 on all recipient writes |

Docs: `requirements.md` FR-A6 (format + table), FR-R1/R2/R3 (new master rules), acceptance criterion "Master recipients always get email and cannot be deactivated or deleted"; `technical-decisions.md` TD-40 (subjects/wording) and TD-41 (master rules); `implementation_progress.md`.

Gates: typecheck, lint, format:check, `npm test`, `npm run test:acceptance`, build.

## 6. Open questions (answer before coding)

1. **Scope of "remove WEBHOOK keywords"**: emails only (subjects, headings, intros, labels), or also the dashboard (nav "Webhook monitors", page titles, "Payment gateway" form field)?
2. **"Payment gateway" row** in emails: rename to "Gateway", or remove the row?
3. **"At least 1 Admin must remain Active"**: you mean at least one **active master recipient** (recipients have Normal/Master, not Admin). Correct? (Dashboard users already require one active admin.)
4. **Deleting masters**: allow deleting a master that is not the last active one, or keep "masters cannot be deleted" (demote first, then delete)?
5. **Inactive master**: receives nothing (proposed), or still receives source-outage emails?
6. **Subject table (§3)**: OK as listed, or different emojis/words?

## 7. Checklist

- [x] §6 answered
- [x] §1 index re-check + tests
- [x] §2 wording + §3 subjects + tests
- [x] §4 recipients rules + tests
- [x] Docs + TD-40/41/42
- [x] Gates run, real results reported
