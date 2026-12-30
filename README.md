# Android-Cache-Architecture--Runixlabs

> Persistent long-context architectural memory, Android/Termux automation, fleet drift detection, MCP hub, and schema-enforced analysis console by **Runixlabs**.

`Android-Cache-Architecture--Runixlabs` is a full-stack Progressive Web App (React 19, Vite, Tailwind CSS v4, Express, TypeScript, Firebase Firestore/Auth, and Gemini Interactions API) built to manage hybrid **Android / Termux / Linux** architectures—including the multi-zone **Yggdrasil** daemon ecosystem (White, Grey, and Black isolation matrices). It pairs zero-decay architectural memory (up to 2M+ token context profiles) with live device telemetry, automated remediation bundles, POSIX idempotency auditing, and native **Model Context Protocol (MCP)** integration.

---

## Core Architecture & Workspaces

The application is organized into **4 focused workspaces** with a global Command Palette (`Ctrl+K` / `Cmd+K`) and mobile bottom navigation:

### 1. Console & Context Vault
- **Schema-Enforced Architectural Query Engine**: Run `CONTEXT_LOOKUP`, `DEPENDENCY_CHECK`, `SYSTEM_DIFF`, and `IMPACT_ANALYSIS` queries against active Gemini models (`Fast Lookup` / `Deep Audit`) with live SSE token streaming and multi-turn follow-ups.
- **Smart Context Select**: Automatically ranks and attaches pinned + top-4 most relevant Context Vault packs within a configurable token budget (24,000 tokens default) with a live budget bar.
- **Context Vault**: Upload (drag-and-drop or file picker), paste, pin, search, filter, and version architecture manifests, `runit` scripts, SQLite schemas, docs, and logs.
- **Local Secret-Redaction Guard**: Scans pasted and uploaded text client-side for API keys, bearer tokens, private key blocks, and `.env` credentials before save—with one-click **Redact Secrets & Save**.
- **Revision History, Diff Viewer & Conflict Detection**: Archives previous versions on every edit, renders line-by-line diffs, supports one-click restore, and flags external version conflicts while editing (**Reload Latest**, **Save as Copy**, or **Keep Mine**).
- **Voice Input & Deep Links**: Web Speech dictation for mobile/DeX and shareable Android/Tasker deep links that pre-fill or launch console queries.

### 2. Topology
- **Interactive Daemon DAG**: Visualizes the Yggdrasil White, Grey, and Black isolation zones, IPC transports (`UDS_SOCK`, `POSIX_SHM`, `LOCAL_PIPE`), dependencies, and memory targets.
- **Blast Radius Analysis**: Inspect downstream dependencies and dispatch targeted impact queries directly to the Console.

### 3. Audit & Plans
- **Live Execution Plans & Rollback Matrix**: Promote query remediations or live alert triggers into checkable, terminal-locked transition pipelines (`ACTIVE` → `COMPLETED` / `ROLLED_BACK`).
- **Runnable Termux Plan Bundles**: Export execution plans as re-entrant POSIX `.sh` scripts featuring SHA-256 integrity headers, `--dry-run` mode, `trap`-based atomic rollback suggestions, and live step callbacks (`POST /api/plans/callback` → SSE `plan_progress`).
- **POSIX Idempotency Auditor**: Scores Termux/runit shell scripts for safety, permissions, re-entrancy, and wake-lock hygiene with AI remediation output.
- **Snapshots & Diff**: Browse, compare, diff, restore, and promote historical query outputs.
- **Architectural Eval Suite & Regression Harness**: Seed 5 golden Yggdrasil invariants (or author custom cases), run individual checks or the full suite against your active system instruction, and track pass/fail gates (`mustInclude` / `mustNotInclude`) and latency in Firestore.

### 4. Deploy & Automate
- **Automation Hub**: Build trigger-driven playbooks linking **Tasker**, **MacroDroid**, **Termux:Tasker**, **ADB Intents**, **Home Assistant**, **Webhooks**, and **runit finish hooks** with downloadable templates and OpenAPI 3.1 spec.
- **MCP Hub (Streamable HTTP + Stdio Bridge)**: Exposes a JSON-RPC 2.0 `/mcp` endpoint plus a zero-dependency downloadable stdio bridge (`mimir-mcp-bridge.mjs`). Includes:
  - Per-tool enable/disable exposure controls (disabled tools are hidden from `tools/list` and blocked on `tools/call`)
  - Composite `mimir_full_triage` tool alongside lookup, blast-radius, telemetry, device-profile, alert-status, dispatch, and POSIX-audit tools
  - Live call count, error count, average latency, and recent call log
  - **Scoped API Tokens**: Issue least-privilege `mmr_*` Bearer tokens (`read`, `telemetry`, `plans`, `dispatch`, `mcp`), SHA-256 hashed at rest and shown once on creation, with instant revocation
- **Device Telemetry, Auto-ID & Fleet Drift Matrix**:
  - Automatic client-hints + User-Agent + Termux telemetry device identification (Samsung DeX, Galaxy Tab/Phone, ARM64/SoC profiles)
  - Multi-device **Fleet Registry** with **Cards / Health Matrix** views, live drift evaluation (wake-lock, down daemons, SQLite WAL bloat, thermal, battery, ABI mismatch), and one-click downloadable **Drift Remediation Scripts**
  - Pure inline SVG **Trend Sparklines** with delta and SQLite WAL growth-spike warnings (>20%)
  - **Threshold Alert Rules** with cooldown windows, 15-minute snooze, trigger acknowledgment, optional native Browser Notifications, and SSRF-guarded outgoing HTTPS webhooks (Discord, ntfy, or generic JSON) with a built-in tester
- **Termux Provisioner**: Generates tuned bare-metal Termux + `termux-services` (`runit`) setup scripts driven by your active target device's recommended SQLite `mmap_size` and worker counts.
- **System Instruction & Intelligence Guide**: Edit and cloud-sync `Android-Cache-Architecture--Runixlabs_system_instruction.md` and inspect strict input/output JSON contracts.

---

## Security & Persistence Architecture

- **Firebase Authentication & Firestore** (8 synced collections, `localStorage` fallback when signed out):
  - `contextPacks` (+ immutable `revisions` subcollection)
  - `querySnapshots`
  - `executionPlans` (terminal state locking on `COMPLETED` / `ROLLED_BACK`)
  - `userPreferences`
  - `automationRules`
  - `managedDevices`
  - `telemetryAlerts` (with `cooldownSec`, `snoozedUntil`, `notifyWebhookUrl`)
  - `evalCases` (regression harness invariants & results)
- **Hardened Security Rules**: Strict owner-only access (`ownerId == request.auth.uid`), verified email enforcement, immutable metadata (`ownerId`, `createdAt`), server timestamp checks (`request.time`), strict `hasOnly()` allowlists, volumetric bounds, and ESLint security-rules validation.
- **API & Outbound Guards**:
  - Optional Bearer token + HMAC-SHA256 replay protection (`X-Mimir-Timestamp` / `X-Mimir-Signature`)
  - Least-privilege SHA-256-hashed scoped API tokens (`mmr_*`)
  - Strict `https://` SSRF filtering on outgoing alert webhooks (blocks localhost, private RFC1918 ranges, link-local/metadata IPs)
  - Client-side secret scanner and redaction before Vault persistence
- **Backup & Briefing Exports**: Full workspace JSON backup export/import (`mimir_backup_v1`) and one-tap downloadable Markdown **Architecture Briefing**.

---

## Key API Endpoints

| Endpoint | Method | Purpose |
| :--- | :--- | :--- |
| `/api/mimir/query` | `POST` | Schema-enforced architectural evaluation (JSON) |
| `/api/mimir/query-stream` | `POST` | Streaming SSE evaluation |
| `/api/telemetry/ingest` | `POST` | Ingest live Termux device & `sv status` telemetry |
| `/api/telemetry/latest` | `GET` | Latest snapshot and ring buffer history |
| `/api/telemetry/reporter.sh` | `GET` | Downloadable Termux telemetry reporter script |
| `/api/telemetry/alerts` | `GET` | Active rules and recent live triggers |
| `/api/telemetry/alerts/sync` | `POST` | Sync rules to live telemetry evaluator |
| `/api/telemetry/alerts/ack` | `POST` | Acknowledge a live alert trigger |
| `/api/telemetry/alerts/test-webhook` | `POST` | Test an SSRF-guarded HTTPS alert webhook |
| `/api/plans/callback` | `POST` | Receive live execution plan step updates (broadcasts SSE `plan_progress`) |
| `/api/automation/dispatch` | `POST` | Dispatch Android/webhook automation events |
| `/api/automation/events/stream` | `GET` | Real-time SSE bus (`telemetry`, `alert`, `plan_progress`, `automation`) |
| `/api/automation/openapi.json` | `GET` | OpenAPI 3.1 specification |
| `/mcp` | `POST` | Streamable HTTP JSON-RPC 2.0 MCP server |
| `/api/mcp/info` | `GET` | MCP manifest (tools, resources, prompts) |
| `/api/mcp/controls` | `GET` / `POST` | Tool exposure toggles, analytics & recent call log |
| `/api/mcp/bridge.mjs` | `GET` | Downloadable zero-dependency MCP stdio bridge |
| `/api/auth/tokens` | `GET` / `POST` | List or mint scoped SHA-256 API tokens |
| `/api/auth/tokens/:id` | `DELETE` | Revoke a scoped API token |

---

## Environment Variables

Configure in `.env` / platform secrets (see `.env.example` — never commit real secrets):

- `GEMINI_API_KEY`: Server-side Gemini API key for architectural analysis, streaming, and AI remediation.
- `APP_URL`: Public service URL used for self-referential links, scripts, and MCP configs.
- `MIMIR_AUTOMATION_TOKEN` *(optional)*: Master Bearer token for external automation/telemetry/MCP callers.
- `MIMIR_WEBHOOK_SECRET` *(optional)*: HMAC-SHA256 signing secret for replay-protected webhooks.

---

## Development & Build Commands

```bash
# Install dependencies
npm install

# Run development server (port 3000)
npm run dev

# Type-check
npm run lint

# Validate Firestore security rules
npx eslint firestore.rules

# Production build (Vite client + esbuild Node server)
npm run build

# Start production server
npm start
```

---

## Roadmap Ideas

- Shared SSE connection multiplexer across components to reduce mobile battery wake-ups
- Content-hashed query caching and response compression for faster repeat lookups
- Eval score history charts across system-instruction revisions
- Automated `plan_progress` persistence to Firestore for cross-device execution sync
- Per-token sliding-window rate limits and circuit breakers for external webhooks & MCP callers

---

Maintained by **Runixlabs**.
