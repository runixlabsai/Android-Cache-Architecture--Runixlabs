# Android-Cache-Architecture--Runixlabs Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Strict Ownership Isolation**: Every document in `contextPacks`, `querySnapshots`, `executionPlans`, and `userPreferences` MUST carry `ownerId == request.auth.uid` and only be readable/writable by its verified owner.
2. **No Blanket List Reads**: `allow list` rules MUST enforce `resource.data.ownerId == request.auth.uid`.
3. **Immutable Metadata**: `ownerId` and `createdAt` can NEVER be mutated after creation.
4. **Server Temporal Integrity**: `createdAt` on create and `updatedAt` on create/update MUST equal `request.time`.
5. **Terminal State Locking**: Once an `executionPlans` document reaches `status == 'COMPLETED'` or `status == 'ROLLED_BACK'`, no further updates are permitted.
6. **Strict Keys & Volumetric Bounds**: All documents reject shadow fields via `hasOnly()`, enforce string `.size()` limits matching `firebase-blueprint.json`, validate ID regexes `^[a-zA-Z0-9_\-]+$`, and guard array lengths and element types.

## 2. The "Dirty Dozen" Adversarial Payloads (Must All Return PERMISSION_DENIED)
1. **Identity Spoofing on Create**: `contextPacks` create with `ownerId: "victim-uid"` by attacker UID.
2. **Unverified Email Write**: Any create/update where `request.auth.token.email_verified == false`.
3. **Shadow Field Injection**: `contextPacks` create with extra ghost field `isAdmin: true`.
4. **ID Poisoning**: Single-document create with document ID containing spaces or 200-char string.
5. **Denial-of-Wallet Oversized String**: `contextPacks` create with `content` > 40,000 characters.
6. **Array Overflow**: `querySnapshots` create with `recommendedActions` length > 30.
7. **Array Element Type Poisoning**: `querySnapshots` create with `targetModules: [12345]`.
8. **Client-Forged Timestamp**: `contextPacks` create with `createdAt: Timestamp(2020-01-01)` instead of `request.time`.
9. **Immutable Field Mutation**: `contextPacks` update attempting to change `ownerId` or `createdAt`.
10. **Terminal State Bypass**: `executionPlans` update on a document whose existing `status` is `'COMPLETED'`.
11. **Cross-Tenant List Scraping**: Unfiltered `list` query on `querySnapshots` without `where('ownerId', '==', uid)`.
12. **Preference Path Mismatch**: Writing `/userPreferences/otherUser` with `ownerId: request.auth.uid`.
13. **Automation Run Counter Forgery on Create**: Creating `/automationRules/{ruleId}` with `runCount: 999` (must start at `0`).
14. **Unsupported Framework Enum Injection**: Creating `/automationRules/{ruleId}` with `framework: "arbitrary_exec"`.
15. **Revision History Tampering**: Attempting to `update` an immutable `/contextPacks/{packId}/revisions/{revisionId}` snapshot.
16. **Version Counter Poisoning**: Updating a `contextPacks` document with `version: -5` or `contentHash` > 64 chars.
17. **Fleet Device ID Mutation**: Updating `/managedDevices/{deviceId}` attempting to mutate `deviceId` or `ownerId`.
18. **Alert Trigger Counter Forgery on Create**: Creating `/telemetryAlerts/{alertId}` with `triggerCount: 50` (must start at `0`).
19. **Unsupported Alert Metric Injection**: Creating `/telemetryAlerts/{alertId}` with `metric: "exec_shell"`.
20. **Eval Case Status Forgery on Create**: Creating `/evalCases/{caseId}` with `lastStatus: "PASS"` or `lastLatencyMs: 12` (must start `'UNTESTED'` and `0`).
21. **Alert Cooldown Out-of-Range**: Updating `/telemetryAlerts/{alertId}` with `cooldownSec: 999999` (max `86400`).
22. **Alert Webhook Oversized URL**: Setting `notifyWebhookUrl` > 320 characters.
23. **Eval Invariant Array Overflow**: Creating `/evalCases/{caseId}` with `mustInclude` or `mustNotInclude` > 20 items.

