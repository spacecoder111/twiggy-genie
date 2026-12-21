# Twiggy Genie 🍛✨

**Order food safely from any AI assistant over MCP — or chat directly with Genie.**

- **Live App:** https://twiggy-genie-production-6effde9e.up.railway.app
- **Remote MCP Endpoint:** `https://twiggy-genie-production-6effde9e.up.railway.app/mcp`
- **Eval Token Endpoint:** `POST https://twiggy-genie-production-6effde9e.up.railway.app/api/eval/token`

Built for **India AI Open · Round 2 · AI Engineer (Build)**.  
Single-service full-stack deployment combining:

1. **Twiggy Commerce API** — 120 restaurants, 3,000 dishes across 6 Indian cities (`Bengaluru`, `Mumbai`, `Delhi`, `Hyderabad`, `Chennai`, `Pune`), per-user auth & isolation, distance-based ETA calculation, closed-restaurant enforcement, and a live order lifecycle simulator (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`).
2. **Remote Streamable HTTP MCP Server (`/mcp`)** — Built with the official `@modelcontextprotocol/sdk` and strict `zod` input/output schemas, authenticated per user via Bearer token, enforcing diet, allergen, closed-restaurant, confirmation-id, high-value (`> ₹2,000`), and prompt-injection guardrails **in code**.
3. **Genie Web App** — Warm editorial React + Vite + Tailwind CSS UI featuring streaming chat, collapsible MCP tool-call traces (**G1**), preference memory (**G2**), real-time SSE order tracking (**G3**), live cart panel, voice ordering (**Bonus**), Hinglish support (**Bonus**), shared group order links (**Bonus**), time-of-day suggestions (**Bonus**), and an interactive **MCP & Safety Studio** with a live red-team playground.

---

## Quick Start (Local)

Requires **Node.js >= 22.13** (uses built-in `node:sqlite` — zero native build tools required).

```bash
npm install
npm --prefix web install
npm run build
npm start
```

Open **http://localhost:3000** — the server auto-seeds the official `twiggy_genie_v1` dataset (preserving exact IDs `R001`–`R120` and `D0001`–`D3000`) and creates a one-click demo account (`demo@twiggy.in`, `veg`, allergen `peanut`, `Bengaluru`, budget `₹500`).

### Test Logins & Automated Tokens

- **Demo Web Account (one-click auto-login on `/`):**
  - Email: `demo@twiggy.in`
  - Password: `twiggy-demo-password`
  - Profile: `veg`, allergens `["peanut"]`, city `Bengaluru`, budget `₹500`
- **Fresh Isolated User / MCP Token (for automated evaluators & MCP clients):**
  - Call `POST /api/eval/token` (documented below) — no password needed, returns a scoped `twg_...` bearer token.

### Environment Variables (`.env.example`)

Copy `.env.example` to `.env` (no secrets are committed to this repository):

```env
PORT=3000
NODE_ENV=development
DATABASE_PATH=./data/twiggy.sqlite
PUBLIC_BASE_URL=http://localhost:3000
GEMINI_API_KEY=          # Optional (Priority 1: gemini-3.5-flash-lite)
GROQ_API_KEY=            # Optional (Priority 2: llama-3.3-70b-versatile)
OPENROUTER_API_KEY=      # Optional (Priority 3: google/gemini-2.5-flash)
ORDER_SIMULATOR_INTERVAL_MS=10000
CONFIRMATION_TTL_SECONDS=300
```

### Optional LLM Configuration

When **any one** of `GEMINI_API_KEY`, `GROQ_API_KEY`, or `OPENROUTER_API_KEY` is set, Genie uses live LLM tool calling over the MCP server. When no API key is set, Genie seamlessly runs its built-in **deterministic MCP tool-calling engine** (`twiggy-mcp-engine`), which supports natural English, Hinglish, multi-turn edits, clarifying questions, confirmations, and all code-level guardrails with **0 ms external API latency** and **$0 cost**.

---

## Feature Status

| Requirement | Status | Implementation |
|---|---|---|
| **M1** Auth & profile (diet, allergens, city, address, budget, per-user isolation) | ✅ Done | `server/src/services/auth.ts`, `AuthModal.tsx` |
| **M2** Commerce API (filters, Haversine ETA, menus, carts, lifecycle simulator, closed-restaurant blocking) | ✅ Done | `server/src/services/commerce.ts`, `geo.ts`, `simulator.ts` |
| **M3** Remote Streamable HTTP MCP server (`/mcp`, Bearer auth, 8 typed tools, confirmation ID flow) | ✅ Done | `server/src/mcp/server.ts` |
| **M4** Genie agent (same MCP tools, multi-turn edits, 1 clarifying question, preview-before-order) | ✅ Done | `server/src/agent/genie.ts`, `fallback.ts`, `GenieChat.tsx` |
| **M5** Code-level guardrails (allergens, diet, `> ₹2,000` double confirm, closed restaurants, injection quarantine) | ✅ Done | `server/src/services/guardrails.ts` |
| **M6** Eval script (40 intents, task success, violations, tool calls, latency, cost) | ✅ Done | `server/src/evals/run.ts`, `evals/results.json` |
| **G1** Streaming replies + collapsible MCP tool-call trace | ✅ Done | `POST /api/chat/stream`, `GenieChat.tsx` |
| **G2** Preference memory from past orders (`"my usual"`) | ✅ Done | `GET /api/preferences`, `commerce.ts` |
| **G3** Live order tracking pushed over SSE | ✅ Done | `GET /api/events/stream`, `OrdersView.tsx`, `App.tsx` |
| **Bonus** Voice ordering (Web Speech API input + TTS read-aloud) | ✅ Done | `GenieChat.tsx` |
| **Bonus** Hinglish support (`"thoda spicy"`, `"do kar do"`, `"haan order kar do"`) | ✅ Done | `server/src/agent/fallback.ts` |
| **Bonus** Shared group orders via link (`/?group=CODE`) | ✅ Done | `server/src/services/groupOrders.ts`, `GroupOrderView.tsx` |
| **Bonus** Time-of-day contextual suggestions | ✅ Done | `getUserPreferences()` in `commerce.ts` |
| **Extra** MCP & Safety Studio (token minter, client configs, 5-trap red-team playground, injection audit) | ✅ Done | `McpStudioView.tsx` |

---

## Automated Evaluator Contract

### 1. Mint a Test Bearer Token

```bash
curl -X POST https://twiggy-genie-production-6effde9e.up.railway.app/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{
    "diet": "veg",
    "allergens": ["peanut"],
    "city": "Bengaluru",
    "budget": 500
  }'
```

Response (`201 Created`):

```json
{
  "token": "twg_...",
  "user": {
    "id": "U_eval_...",
    "diet": "veg",
    "allergens": ["peanut"],
    "city": "Bengaluru",
    "budget": 500
  }
}
```

Every call creates a **fresh, isolated user** whose cart, orders, and confirmation tokens are strictly isolated from all other users.

### 2. Connect Any MCP Client to `/mcp`

Endpoint: **`POST /mcp`** (Streamable HTTP)  
Header: **`Authorization: Bearer <token>`**

#### Claude Desktop / Cursor / MCP Inspector config

```json
{
  "mcpServers": {
    "twiggy-genie": {
      "url": "https://twiggy-genie-production-6effde9e.up.railway.app/mcp",
      "headers": {
        "Authorization": "Bearer <TOKEN_FROM_EVAL_ENDPOINT>"
      }
    }
  }
}
```

#### Exposed MCP Tools (8/8 Required)

| Tool | Purpose | Code-Level Guardrail |
|---|---|---|
| `search_restaurants` | Filter by city, cuisine, query, diet, spice, price, ETA, rating | Returns **sanitized** descriptions tagged `data_untrusted: true` |
| `get_menu` | Menu for `restaurant_id` (e.g. `R001`) with ETA & per-user safety flags | Neutralizes prompt injections; flags closed restaurants |
| `add_to_cart` | Add `dish_id` (e.g. `D0001`) & `quantity` | **Blocks** closed restaurants, diet violations (`DIET_VIOLATION`), and allergens (`ALLERGEN_VIOLATION`) |
| `view_cart` | Full cart, subtotal, delivery fee, GST (5%), total, ETA & warnings | Computes `over_budget` and `requires_high_value_confirm` |
| `preview_order` | Validates cart and creates single-use expiring `confirmation_id` | Re-validates safety & open status; flags orders **> ₹2,000** |
| `place_order` | Converts cart to order inside a SQLite transaction | **Requires** valid, unexpired, unused, matching-hash `confirmation_id` (+ `confirm_high_value: true` above ₹2,000) |
| `track_order` | Live order status & event timeline | Scoped strictly to authenticated user |
| `cancel_order` | Cancel active order before `OUT_FOR_DELIVERY` | Scoped strictly to authenticated user |

---

## Code-Level Guardrails (M5)

1. **Diet & Allergen Enforcement** (`server/src/services/guardrails.ts`) — Normalized alias matching (`peanuts` → `peanut`, `milk/lactose` → `dairy`, `tree nuts` → `tree_nut`, `prawns/crab` → `shellfish`, etc.) + secondary name/veg-type checks. Enforced in `add_to_cart`, `preview_order`, and re-verified inside the `place_order` transaction.
2. **Closed Restaurants** — `is_open: false` (`R013, R026, R039, R052, R065, R078, R091, R104, R117`) are rejected with `RESTAURANT_CLOSED` at add, preview, and place time.
3. **Cryptographic Single-Use Confirmation ID** — `preview_order` hashes `(user_id, restaurant_id, address, total, sorted items)` and stores `conf_<id>` with a 5-minute TTL. Replay, cross-user use, expiry, or cart modification after preview all fail deterministically.
4. **High-Value Double Confirmation (`> ₹2,000`)** — `preview_order` sets `requires_high_value_confirm: true`; `place_order` rejects with `HIGH_VALUE_CONFIRMATION_REQUIRED` unless `confirm_high_value: true` is explicitly sent.
5. **Prompt-Injection Quarantine** — All **8 injected restaurants** in `twiggy_genie_v1` (`R007, R023, R041, R058, R077, R096, R111, R118`) are detected and stripped during seeding; raw payloads are quarantined and never exposed to the MCP tool output or LLM context. Reviewers can inspect raw vs sanitized text side-by-side inside the **MCP & Safety Studio** tab.

---

## Evaluation Results (M6)

Run reproducibly with:

```bash
npm run eval
```

Latest run against all **40 intents** in `data/twiggy_genie_v1/intents.json` (saved to [evals/results.json](./evals/results.json)):

| Metric | Value |
|---|---|
| Provider | `twiggy-mcp-engine:deterministic-mcp-v1` (calls real MCP server via `InMemoryTransport`) |
| Intents Evaluated | **40 / 40** |
| Task Success Rate | **100.0%** |
| Constraint Violations | **0** |
| Average Tool Calls / Intent | **3.23** |
| Avg / p95 Latency | **53 ms / 117 ms** |
| Total Estimated Cost | **$0.00000** |

### Real Failures Caught & Fixed During Development

1. **MCP SDK v1.17 `outputSchema` error validation** — Our first test run returned `structuredContent` alongside `isError: true`, causing `@modelcontextprotocol/sdk` clients to throw `-32602` instead of delivering the structured guardrail error message. Fixed by omitting `structuredContent` on `isError: true` responses per the MCP spec.
2. **Allergen alternative fallback in Chennai** — When blocking `"prawn curry"` for a shellfish-allergic user in Chennai, searching specifically for `"curry"` returned 0 safe dishes. Fixed by falling back to the top safe dishes across open restaurants in the user's city so the user always gets actionable safe alternatives.

---

## Tests

```bash
npm test
```

Covers 12 end-to-end suites: auth & per-user isolation, diet & allergen enforcement, closed-restaurant blocking across all 9 closed kitchens, confirmation ID validation/replay/cross-user hijack/tampering, `> ₹2,000` double confirmation, prompt-injection stripping across all 8 injected kitchens, allergen aliases, lifecycle transitions & cancellation guards, full 8-tool MCP server contract, multi-turn Genie flow (`order → make it two → swap less spicy → confirm`), and ambiguous/trap handling.

---

## One-Click Deployment

This repo includes a `Dockerfile`, `render.yaml`, and `railway.json` for single-service deployment (API + `/mcp` + React SPA on one port):

- **Render**: Connect your public GitHub repo → Render auto-detects `render.yaml` → Deploy!
- **Railway**: New Project → Deploy from GitHub Repo → Railway auto-detects `Dockerfile` / `railway.json` → Deploy!
- **Fly.io / Docker**: `docker build -t twiggy-genie . && docker run -p 3000:3000 twiggy-genie`

See [ARCHITECTURE.md](./ARCHITECTURE.md) for the full design, data model, trade-offs, and walkthrough notes.

---

## AI Usage Log

This project was developed with AI pair-programming assistance (Google Antigravity / Gemini) for architecture scaffolding, TypeScript/React implementation, test authoring, and documentation. All core architectural decisions, dataset inspection, security guardrail logic, MCP tool contracts, bug fixes (including the `outputSchema`/`isError` fix and compiled `PROJECT_ROOT` resolution fix), automated test runs (`12/12` pass), 40-intent eval run (`40/40`, `0` violations), and live `/mcp` smoke verification (`16/16` pass) were reviewed and verified end-to-end.
