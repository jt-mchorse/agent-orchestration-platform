# Session History (human-readable)

Chronological log of work sessions. Most recent first below the divider.

---

## 2026-05-15 — Issue #1: lock the agent use case
**Duration:** ~35 min · **Branch:** `session/2026-05-15-0945-issue-01`

- Decided **PR review agent** (D-002) over research brief, with a five-criterion table in `docs/use-case.md` and the alternative explicitly recorded as rejected.
- Committed two real PR fixtures from the portfolio (`vector-search-at-scale#6` Terraform infra and `rag-production-kit#9` hybrid retrieval) under `fixtures/sample-prs/` covering distinct review surfaces (HCL/shell vs. Python implementation), plus a v1 schema doc.
- Backfilled `README.md` "What this is" and replaced placeholders elsewhere; rewrote `docs/architecture.md` with a layered diagram showing what's locked here vs. pending in #2/#3/#4/#6/#7.

**Why this work, this session:** Every downstream issue (#2 tools, #3 planner, #4 HITL, #6 trace UI, #7 evals) targets a specific agent shape; without this decision they all sit blocked on abstract speculation.

**Open questions / blockers:** None. TS scaffolding deliberately deferred to #2 to avoid dead surface.

**Next session:** Issue #2 — implement the five-tool registry whose contracts are now listed in `docs/use-case.md`, including the custom `portfolio-context` MCP server.

---

## 2026-05-15 — Issue #2: tool registry + four PR-review tools
**Duration:** ~65 min · **Branch:** `session/2026-05-15-1908-issue-2`

- Stood up the TypeScript package skeleton (strict tsconfig, vitest, zod for tool schemas, CI workflow upgraded from stub to real typecheck+test on Node 20) and built a generic `ToolRegistry` that validates both inputs and outputs against per-tool zod schemas. Output validation is the load-bearing part: it locks the contract the planner (#3) will rely on.
- Implemented four of the five tools listed in `docs/use-case.md`, all in replay mode against the committed fixtures: `fetch_pr` (load by `owner/repo#number`), `read_file_at_ref` (file-cache lookup, falls back to reconstructing added-status files from fixture patches), `search_repo` (substring match across fixture file paths and patches), `run_check` (CI status from a fixtures/checks/ slug, with a `missing_fixture` sentinel rather than throwing so the agent can branch). Live-mode is stubbed on all four so contracts stay stable when the planner wires the real GitHub client.
- 17 vitest tests across the registry and four tools; full suite runs in ~330 ms.

**Why this work, this session:** Without a stable tool surface, the planner (#3) has nothing to plan against. Building the registry around zod schemas means #3 can wire tools by name without re-deriving contracts.

**Open questions / blockers:** Custom MCP server `portfolio-context` remains open on issue #2 — it's a sizeable deliverable on its own (exposes the target repo's `MEMORY/core_decisions_*.md` to the agent) and benefits from focused time. Will also land in `mcp-server-cookbook` per use-case doc.

**Next session:** Build `portfolio-context` MCP server to close out #2, OR move to #3 (planner) and circle back to the MCP server when its consumers exist.

---

## 2026-05-15 — Issue #2 (continued): portfolio-context MCP server + 5th tool
**Duration:** ~55 min · **Branch:** `session/2026-05-15-1908-issue-2` (continuation)

- Built the custom MCP server under `mcp-server/portfolio-context/`, split into a pure parser (`decisions.ts`, with explicit handling for `null` / `[]` / inline arrays / `#`-prefixed issue refs), an in-process server factory (`server.ts` registering `get_repo_core_decisions`), and a thin stdio bin (`bin.ts`) wired into `package.json`'s `bin` field as `portfolio-context-mcp` for Claude-Desktop-style use. The server validates the requested repo slug against `[A-Za-z0-9_.\-]` before joining to `PORTFOLIO_ROOT` so requests cannot escape the root.
- Added the fifth tool `get_portfolio_context` in `src/tools/`. It uses an injectable `connect` factory; the default embeds the server in-process via `InMemoryTransport` so the agent doesn't need to manage a subprocess. The protocol exchange is real MCP — only the transport differs from production stdio.
- 17 new tests across parser, server (end-to-end via `InMemoryTransport`, including the missing-file and path-escape paths), and registry tool. Total now 34/34 green; typecheck clean; build emits a runnable `dist/mcp-server/portfolio-context/bin.js`. Bumped `zod` minimum to `^3.25` to satisfy the MCP SDK's peer-dep range.

**Why this work, this session:** It was the one acceptance criterion still open on #2 ("MCP server runs locally and is invokable from the agent"). The planner (#3) and eval suite (#7) both benefit from being able to ask "what's the recorded decision context for *this* repo?" against the standard MCP protocol rather than reaching into the filesystem directly.

**Open questions / blockers:** None for #2. Considered mirroring `portfolio-context` into `mcp-server-cookbook` per the use-case doc's aside, but on re-reading the cookbook's §2 spec (4 generic production-pattern servers: Postgres, filesystem-sandbox, API-wrapper, internal-tools-bridge) the portfolio-context server is too repo-specific to belong there — it stays in this repo where its consumer lives.

**Next session:** #3 (planner→executor→re-planner loop) — full tool surface is now available; or #4 (HITL checkpoints), which is independent of the planner shape.

---

## 2026-05-15 — Issue #4: HITL checkpoints for destructive tools
**Duration:** ~35 min · **Branch:** `session/2026-05-15-2322-issue-4`

- Added a `Tool.annotations.destructive` flag (with a required `destructiveReason` enforced at registration) and an `approvals` provider on `ToolContext`. The registry intercepts destructive invocations and throws a typed `ToolError` (`approval_missing` if no provider, `approval_denied` if the provider returned `approved: false`) before the underlying tool runs. The underlying tool only executes on `approved: true`, so a CLI/UI can't accidentally skip the gate.
- Shipped the first real destructive consumer: a `post_review_comment` tool that renders the structured review (summary + findings + recommendation) and returns the preview in replay mode, with live mode stubbed for the planner (#3). This makes the destructive flag a real feature rather than dead config.
- CLI approval helper (`src/agent/cli-approval.ts`) implements the provider contract via stderr prompt + stdin y/n, with two convenience singletons — `autoApproveProvider` (for replay/test paths) and `denyAllProvider` (safe-by-default). 10 new vitest tests across the registry gate, the destructive tool's preview rendering, and the CLI prompt's y / empty paths. Total now 44/44 green.

**Why this work, this session:** With ~100 min left after #2 and a #3-or-#4 fork, taking #4 first means the planner (#3) lands into a registry that already enforces destructive approvals — no follow-up needed to thread the gate through. The strict "lowest unblocked priority:high" selection rule would have chosen #3 (90 min estimated, tight for remaining budget); the deviation is documented in the issue plan comment and noted here.

**Open questions / blockers:** AC2 says "Pause-and-resume mechanic works in CLI + UI." The CLI half is done; the UI half belongs in #6 (trace UI) where the React surface lives. Captured in the issue close comment, not a separate blocker.

**Next session:** #3 (planner→executor→re-planner loop). The registry now enforces approvals; the planner just routes `post_review_comment` through it like any other tool.

## 2026-05-16 — Issue #3: Planner → Executor → Re-planner loop
**Duration:** ~50 min · **Branch:** `session/2026-05-16-0322-issue-3`

- Shipped the agent loop as three small modules under `src/agent/`: `types.ts` (the `Plan`/`PlannedStep`/`Observation`/`PlannerState`/`ReplanReason`/`Review`/`Finding` shapes matching the `docs/use-case.md` contract), `planner.ts` (`Planner` interface and `ScriptedPlanner` test utility — D-003), `trace.ts` (append-only `TraceEvent` log with a pluggable clock, distributed-Omit type to keep the discriminated union sound), and `executor.ts` (`AgentRun` with `DEFAULT_MAX_REPLANS = 5` — D-004).
- The executor walks `plan.steps` in order; on a `ToolError` it asks the planner to `revise(state, reason)` with a `ReplanReason` variant that distinguishes `tool_error` from `approval_denied` so the planner can branch on intent. The trace logs every decision (every `PlannedStep.rationale`) plus `re_plan_triggered` between a failing observation and the next plan, and ends in either `finalized` or `aborted` (`max_replans_exceeded:N`).
- 13 new hermetic tests covering happy path (multi-step plan, rationale-in-trace, empty plan), re-plan (tool error → revise → resume, approval_denied → distinct trigger, budget exhaustion → abort + still finalize), non-`ToolError` re-throw, `PlannerState` accumulation in `revise()` and `finalize()`, `Trace` clock + defensive copy + `ofKind` filtering, and a wired-up integration test that runs `buildDefaultRegistry()` against the committed `rag-production-kit#9` fixture and asserts the executor produced a single plan, no replans, and a real summary derived from the fetched PR. Suite total now 57/57 green.
- `docs/architecture.md` mermaid relabels #3 as shipped and the agent box names `initialPlan / revise / finalize`. New "Agent loop (this PR — issue #3)" subsection documents the interface and the two re-plan triggers. The "Pending downstream" list shrinks to just #6 and #7.
- D-003 (three-method `Planner` interface) and D-004 (replan-budget default 5, configurable) recorded with full alternatives and reasoning.

**Why this work, this session:** #3 is the last *agent-core* piece — #6 and #7 are persistence and evals layered on top. The LLM-driven `AnthropicPlanner` is deliberately deferred (per the plan comment): the loop's contract is testable end-to-end with `ScriptedPlanner` today, and the LLM implementation is much easier to build once #6 gives it traces to learn from and #7 gives it eval gates.

**Open questions / blockers:** None for the loop itself. `AnthropicPlanner` lands alongside #6/#7 (filed separately). PR posting via `post_review_comment` already routes through the registry's destructive gate from #4; the planner just calls the tool like any other one.

**Next session:** Either #6 (Postgres trace persistence + minimal React UI — the `Trace` here is the in-memory shape #6 mirrors) or #7 (eval suite importing `llm-eval-harness`). Both are unblocked.

## 2026-05-16 — Issue #6: Trace observability (Postgres + React-via-CDN viewer)
**Duration:** ~65 min · **Branch:** `session/2026-05-16-0333-issue-6`

- Shipped the trace persistence layer in `infra/postgres/init.sql`: two tables — `runs` (PR coordinates, started_at / finalized_at, status, aggregated cost, recommendation/summary) and `trace_events` (run_id FK, seq, ts, kind, jsonb payload). Cost columns are NUMERIC(12,6) for dollars and BIGINT for token totals. `docker-compose.yml` brings up Postgres 16 on host port 5433 so it doesn't collide with `rag-production-kit`'s 5432.
- `src/trace/store.ts` — `TraceStore` interface + `MemoryStore` for hermetic tests. `aggregateCost(events)` sums each `Observation.cost` field across the run and skips missing values rather than treating them as zero (D-005). `src/trace/pg-store.ts` is the Postgres-backed implementation; `pg` is lazy-imported and listed as `optionalDependencies` so the package loads cleanly without it.
- `Observation` extended with optional `cost?: { input_tokens, output_tokens, dollars }` in `src/agent/types.ts`. The executor doesn't synthesize it — tools and the LLM-driven planner (future) report it. The seam is enough for #7 to start measuring without further plumbing.
- `src/ui/server.ts` is the trace viewer's HTTP server — `http.createServer` + four routes (`/`, `/app.js`, `/api/runs`, `/api/runs/:run_id`). `src/ui/index.html` + `src/ui/app.js` is the React 18 UI loaded via an ESM import map pointing at `esm.sh`, with `htm` for JSX-free templating (D-006). No bundler, no npm-side React. One list screen with cost columns, one run-detail screen with a chronological timeline keyed off the event `kind`. Run with `npm run trace:server -- --memory` (seeds two sample runs) or against `DATABASE_URL`.
- 20 new tests across `test/trace/store.test.ts` (cost aggregation math, MemoryStore round-trip, status derivation, pagination, defensive copies) and `test/ui/server.test.ts` (all 4 endpoints, limit/offset clamping, 404 path). Total now 77 hermetic + 4 pg-integration (skipped without `DATABASE_URL`). CI gets a new `pg-integration` job that brings up a Postgres service container, applies `init.sql`, and runs the marked tests.
- `docs/architecture.md` mermaid relabels the trace box "Trace store (issue #6 — shipped)" with the React-via-CDN viewer; new "Trace persistence + viewer" subsection. Pending downstream shrinks to just #7. Smoke-tested the viewer locally: `npm run trace:server -- --memory` boots, `/api/runs` returns the two seeded rows with cost, `/api/runs/sample-finalized` returns the full event log.
- Two decisions: D-005 (finalize-time persistence + skip-missing-cost semantics) and D-006 (React via ESM CDN + `htm`, no bundler).

**Why this work, this session:** #6 was the last "agent-core-plus-persistence" piece before #7 can land — the eval suite needs a place to read runs from, and the cost-aggregation contract needs to exist before any planner that emits cost can be evaluated. With the Trace shape from #3 already mirroring the persistence schema, this session was 70% serialization and 30% UI.

**Open questions / blockers:** None. The viewer renders against a memory-seeded sample on local boot; against a real PG it'll show whatever runs persist. The "minimal React UI" requirement is interpreted as React-the-library-running-in-the-browser, not React-the-build-toolchain — D-006 spells out why.

**Next session:** #7 (eval suite, the last open priority:high on this repo). The `Review` shape it'll score against is now persisted and aggregatable, so the eval delta becomes a real number rather than a forward-reference.

## 2026-05-16 — Issue #7: Agent eval suite
**Duration:** ~50 min · **Branch:** `session/2026-05-16-0445-issue-7`

- Shipped the agent eval suite in `src/eval/` across three modules: `score.ts` (scoring math), `runner.ts` (agent + golden discovery + aggregation), `comment.ts` (sticky-PR-comment renderer + upsert via stdlib-only urllib equivalent in node).
- Hand-labeled golden reviews committed under `fixtures/sample-prs/*.golden.json` for the two existing fixture PRs: rag-production-kit#9 (approve_with_comments, 3 findings centered on chunk-id collisions + per-method-ranks coverage + RRF provenance praise) and vector-search-at-scale#6 (request_changes, 3 findings centered on IAM scope + open security group + missing cost disclosure).
- `scoreReview(actual, golden)` returns three sub-metrics: exact-class recommendation match (0/1), findings F1 against a severity-keyed greedy 1:1 fuzzy match (D-011, Jaccard threshold 0.30), and a summary length-ratio. Composite is `0.5 × recommendation + 0.4 × findings_f1 + 0.1 × summary_length` — weights reflect the relative stakes (getting the recommendation right is what a human reviewer would actually use).
- `evaluateAll(cases)` runs the agent against each fixture using the existing `AgentRun` from #3 with a `ScriptedPlanner` placeholder (the heuristic `_buildScriptedReview` produces a deliberately-mediocre review so the eval has something to score; once `AnthropicPlanner` lands it swaps in cleanly). The CI run reports the placeholder's baseline numbers: composite 0.345, 50% recommendation accuracy, 0 findings F1 (the scripted agent doesn't emit findings).
- `.github/workflows/eval.yml` runs on `pull_request`, dry-runs the eval to log preview, then upserts the sticky PR comment. Uses hidden HTML marker `<!-- agent-eval:sticky-comment -->` (D-010, distinct from llm-eval-harness's marker so consumers running both don't collide).
- 33 new tests across `test/eval/{score,runner,comment}.test.ts`: jaccard math, finding-matching semantics (severity gate, threshold, 1:1 greedy), scoreReview composite weighting, edge cases (empty summary, no findings), the agent runner against the real committed fixtures, the comment markdown shape + sticky-comment plumbing against an in-process FakeGithub. Suite total: 110/110 pass + 4 skipped (the existing pg-integration tests); typecheck clean.
- D-010 (TS-only, no python eval-harness pip install in CI) and D-011 (greedy 1:1 severity-keyed matching) recorded.

**Why this work, this session:** #7 was the last open priority:high in agent-orchestration-platform. With the eval suite shipped, the repo hits v0.1: README + arch + quickstart + working agent loop + trace observability + eval suite + MEMORY + MIT.

**Open questions / blockers:** None. Real LLM-driven reviews (and thus higher composite scores) come from `AnthropicPlanner` landing — the seam is the `Planner` interface from #3.

**Next session:** All priority:high closed across most repos in this multi-issue session. Either start polishing or move to one of the remaining repos with a high open.


## 2026-05-17 — Issue #5: Per-tool retry and one-hop fallback
**Duration:** ~50 min · **Branch:** `session/2026-05-17-1915-issue-05`

- Extended `ToolAnnotations` with two optional fields: `retry: RetryPolicy` (`maxAttempts`, `backoffMs`, `backoffMultiplier` defaulting to 2.0, `retryableErrorKinds` defaulting to `["internal"]`) and `fallbackTo: string` (D-012). Validation and approval ToolError kinds are never retried by default — they're deterministic per input, so a second attempt with the same payload is guaranteed to fail.
- New module `src/agent/retry.ts` with a pure `withRetry(fn, policy, onAttempt, sleep)` helper. It knows nothing about the trace, the registry, or the planner; the executor wires `onAttempt` to emit `retry_attempted` events and forwards a pluggable `sleep` so tests run synchronously with a recorded-no-op clock.
- New executor method `runStepWithRetryAndFallback(step)` orchestrates the three recovery layers in order: retry on the primary → one-hop fallback (the primary's `annotations.fallbackTo`) → planner replan (existing). The planner sees **exactly one observation per step** regardless of how many retries or fallbacks fired — recovery details live in the trace, not in the planner's input.
- New trace event variants `retry_attempted` (`toolName`, `attempt`, `backoffMs`, `error`) and `fallback_used` (`from`, `to`, `error`). The `ReplanReason.toolName` now uses `error.toolName` rather than `step.tool`, so a replan triggered by a fallback's failure reports the fallback's name — more honest, and the existing replan tests still pass because primary == fallback name when no fallback fired.
- Fallback graph hygiene: only one hop is followed. The fallback's own `fallbackTo` is ignored, making cycles impossible by construction. A `fallbackTo` pointing at an unregistered tool surfaces as an `internal` ToolError observation (the orphan name appears in the message) rather than crashing the run.
- 15 new tests: 9 unit in `test/agent/retry.test.ts` (happy-path-no-sleep, transient-then-success, configurable multiplier, non-ToolError-not-retried, validation-kinds-not-retried-by-default, custom retryable kind, exhaustion-surfaces-final-error, `maxAttempts=0`-clamps-to-1, defaults sanity-check) + 6 integration in `test/agent/executor.test.ts` (retry-then-success, retry-exhausted-then-fallback, only-one-observation-when-both-fire, both-exhausted-triggers-replan-with-fallback-tool-name, missing-fallback-target-surfaces-as-observation, single-hop-not-chain). Suite total: 125/125 pass + 4 skipped. Typecheck clean.
- README adds a "Retry and fallback (#5)" subsection under HITL with a 10-line example. `docs/architecture.md` adds a "Recovery layers (this PR — issue #5)" subsection with the layered-text diagram, event listing, and the one-hop + misconfig-surfacing semantics spelled out.

**Why this work, this session:** Issue #5 was the only remaining `priority:med` open on this repo and brings the recovery story to parity with the existing replan layer. The data-with-the-tool placement (D-012) is consistent with how destructive annotations + retry policy live alongside each other on the tool definition — a registry consumer sees the full operational policy in `registry.list()` without consulting an external map. The "one observation per step" invariant matters because the planner's mental model is per-step; if retries surfaced as separate observations, every planner would have to learn to ignore them.

**Open questions / blockers:** None on this issue. Per-run dynamic retry policy override (executor-side knob) is deferred — the annotation-only path covers the acceptance criteria and a follow-up issue can land it cleanly if a real workload needs it. Exponential backoff with jitter is similarly a knob, not a capability gap, and the deterministic schedule keeps tests readable.

**Next session:** The repo now has no `priority:high` and no `priority:med` open. Either move on to the next 36h+-untouched repo (`nextjs-streaming-ai-patterns`), or file polishing issues (e.g., the `AnthropicPlanner` swap-in that #3's exit context flags, or a follow-up `bench_recovery.py` that demonstrates the trace events under a realistic flaky-tool workload).

## 2026-05-18 — Issue #15: README truth pass — real eval numbers published

**Duration:** ~30 min · **Branch:** `session/2026-05-18-2318-issue-15`

- Repaired README drift. All seven feature issues are closed, but Quickstart, Benchmarks/Results, and Demo sections all framed substantial work as "pending #N" with #N already closed. Rewrote each: Quickstart now covers all three runnable surfaces (registry, `npm run eval -- --dry-run`, `npm run trace:server`); Benchmarks/Results publishes the real composite (0.345), recommendation accuracy (50%), and findings F1 (0.000) from the scripted planner against the two hand-labeled fixtures, with honest disclosure that the composite is deliberately low because the current planner is a baseline; Demo describes today's state and tracks the captured GIF/video as low-priority follow-up #16.
- Added `scripts/render-eval-snapshot.ts` (calls `renderEvalMarkdown(evaluateAll(discoverCases(...)))` and writes `docs/eval_snapshot.md` — no npm header, no per-run timestamp) and committed the resulting `docs/eval_snapshot.md` as the source of truth. `test/readme-snapshot.test.ts` (11 tests) locks three layers: the committed snapshot byte-matches the live renderer; the README's composite / accuracy / F1 / per-fixture rows match the renderer's numbers; every `npm run <name>` and bare `npm <verb>` in the README maps to a real script in `package.json`. Verified the failure path by tampering the snapshot's composite — test fired with regen hint, regenerating restored.
- 125 → 136 tests. `npm test`, `npm run typecheck`, `npm run build` all clean. Same hygiene pattern as today's sister-repo snapshot PRs (`llm-cost-optimizer`, `prompt-regression-suite`, `rag-production-kit`, `nextjs-streaming-ai-patterns`).

**Why this work, this session:** Two of three "pending" sections in the README pointed at issues that closed weeks ago. With a deterministic scripted planner already producing real numbers via `npm run eval -- --dry-run`, the right move was to publish them (with honest disclosure of the baseline state) and lock the table to the renderer so the next planner upgrade can't silently desync the docs.

**Open questions / blockers:** Real (LLM-backed) planner numbers are still operator action (requires `ANTHROPIC_API_KEY`); scripted planner numbers are the published baseline. Captured 60s GIF/video remains unbuilt — owned by #16.

**Next session:** All open issues except the new low-priority demo capture (#16) are closed. Substantive feature work for this repo is done.

## 2026-05-20 — Issue #18: lock src/index.ts public surface (TS variant)
**Duration:** ~30 min · **Branch:** `session/2026-05-20-0342-issue-18`

- Added `test/public-surface.test.ts` (vitest, 4 test definitions, 6 test items after `it.each` expansion). First TypeScript translation of the portfolio-wide public-surface hygiene pattern (eight Python predecessors). Four axes adapted from the Python `tests/test_public_surface.py` template: `package.json#version` semver (TS analog of `__version__`); `Object.keys(import * as Index)` defined-and-non-null (analog of `__all__`); README's three quoted import names resolve (`buildDefaultRegistry`, `createCliApprovalProvider`, `autoApproveProvider`); `package.json#bin.portfolio-context-mcp` maps via tsconfig `rootDir`/`outDir` back to `mcp-server/portfolio-context/bin.ts` as the pre-build source-of-truth (CI's test job doesn't run `tsc` first, so verifying `dist/` would need a build step).
- Type-only exports (`export type { ... }`) are intentionally out of scope — they don't exist at runtime, so `Object.keys` can't see them; future iteration if drift in type exports proves to be a real failure mode.
- Tamper-verified three axes: bad `package.json#version`, rename `export function buildDefaultRegistry` so it's no longer exported, bad bin target. All fire with the regen hint and the dropped name.
- Full suite 142/142 (was 136; +6 new). `npm run typecheck` clean.

**Why this work, this session:** Tenth strike of the portfolio-wide public-surface hygiene pattern, but the FIRST TypeScript one. Sets the template the remaining two pure-TS repos (`nextjs-streaming-ai-patterns`, `ai-app-integration-tests`) can copy.

**Open questions / blockers:** None — PR ready for review.

**Next session:** Apply the same TS template to `nextjs-streaming-ai-patterns` and `ai-app-integration-tests`. Both are pure-TS portfolio repos with public-surface entry points that haven't been locked yet.

## 2026-05-21 — Issue #16: 60-second demo capture script
**Duration:** ~25 min · **Branch:** `session/2026-05-21-1940-issue-16` · **PR:** #20

- Added `scripts/capture_demo.sh` driving the two surfaces from the README's Demo section: `npm run eval -- --dry-run` (prints the rendered sticky-comment markdown + composite/per-fixture table; fixtures committed under `fixtures/sample-prs/` so hermetic), then `npm run trace:server -- --memory` spawned in the background, `curl /api/runs` to show the two seeded synthetic runs (sample-finalized, sample-aborted) the React UI consumes, then SIGTERM via EXIT trap so the demo can't leave a port-holder behind. Port-poll loop (250ms × 25 attempts) before curl so slower CI machines don't race.
- Added `test/capture-demo-smoke.test.ts` (vitest, 4 tests) that spawns the script with `PACE=0` and asserts: exit 0; the `<!-- agent-eval:sticky-comment -->` marker is present (load-bearing for the GH Action's in-place comment edit); the composite + per-fixture table headers are present; both seeded runs appear in the /api/runs JSON; the response envelope shape (`runs`/`limit`/`offset`) the React UI binds against is locked from the capture path too; script exists and is executable.
- Deliberate design choice documented inline in the script: the browser tour stays *out* of the script. Driving a browser would need Playwright/Puppeteer (heavy new dep). The /api/runs JSON is what the React UI consumes; curl-then-assert gives the same protection from a different angle. JT records the browser portion separately during the trace-server section of the recording.
- README "Demo" section: "**pending**" line replaced with the real invocation, the PgStore-vs-MemoryStore distinction, and a pointer to the smoke test as the bitrot guard. 146/146 tests pass, `tsc --noEmit` clean.

**Why this work, this session:** Ninth repo to land the `scripts/capture_demo.sh` pattern this week, and the first TypeScript-flavored one in the run. Issue #16 was the explicit owner of the README's pending demo claim and was sitting at `priority:low` — closing it cleanly closes the last quality-bar gap in this repo's v0.1 story.

**Open questions / blockers:** None. The browser tour is JT's separate recording step; the script's epilogue tells the operator how to open the UI manually for that purpose.

**Next session:** Continue the multi-issue loop if time. nextjs-streaming-ai-patterns #12 is the next stale repo in §8 build order.

## 2026-05-22 — Rename `unsupported_in_replay` → `unsupported_in_live` (#21)

**Duration:** ~30 min. **Issue:** [#21](https://github.com/jt-mchorse/agent-orchestration-platform/issues/21). **PR:** TBD.

`ToolErrorKind` carried a literal called `unsupported_in_replay`. Reading the five throw sites (`fetch-pr`, `read-file-at-ref`, `run-check`, `search-repo`, `post-review-comment`), every one of them threw the kind when `ctx.mode === "live"` — i.e. the opposite of what the name said. The retry helper's docstring further reinforced the mislabel by calling the kind "a fixture gap, not a transient failure" — fixture gaps are actually surfaced via `not_found`, not via the misnamed kind. Caller code that branches on `ToolError.kind` was reading a label that pointed the wrong way.

Renamed the literal to `unsupported_in_live` and updated the seven touch points (the type, five throw sites, retry.ts docstring, agent/types.ts docstring, and `docs/architecture.md`'s replan-trigger taxonomy). Regenerated `dist/` via `npm run build`. Retry semantics unchanged — the kind was non-retryable by default before (only `internal` is default-retryable), and it's still non-retryable now; only the label moved.

Two lock tests ship alongside, in different layers: `test/tools/live-mode-error-kind.test.ts` calls every tool with a live-mode stub and pins `error.kind === "unsupported_in_live"` at the runtime layer (`post_review_comment` routes through `autoApproveProvider` so the destructive gate clears before the stub fires); `test/tools/error-kind-source-snapshot.test.ts` reads `src/tools/types.ts`, `src/agent/retry.ts`, and `docs/architecture.md` and asserts the new name is present and the legacy name is gone, so a future copy-paste can't reintroduce the misnamed literal even if no test happens to exercise a live-mode path. That's the same belt-and-braces pattern this portfolio's other read-snapshot tests use.

Why prioritized: this is the fifth post-v0.1 silent-drift fix landing tonight (after `embedding-model-shootout` #17, `chunking-strategies-lab` #19, `vector-search-at-scale` #19, `python-async-llm-pipelines` #21). All five are different shapes of the same family — labels/docs/contracts that drift from code behavior. Closing them as a batch braces the portfolio against handoff §10's longest rule ("do not invent benchmark numbers" generalizes to "do not let labels lie about what they label"). Open questions / followups: actually wiring live mode for any tool is a separate scope; #3's planner GitHub-client seam is where that work would land. The kind rename doesn't unblock or block that — both directions remain reachable.

## 2026-05-23 — Architecture-doc steady-state rewrite + lock (#23)

**Duration:** ~40 min. **Issue:** [#23](https://github.com/jt-mchorse/agent-orchestration-platform/issues/23). **PR:** [#24](https://github.com/jt-mchorse/agent-orchestration-platform/pull/24).

This was the **only repo with real drift** in the night's five-sister-issue sweep. The doc was committed alongside the substrate PR (issue #1) and never reframed; six section headers + two paragraphs carried pre-shipping `this PR — issue #N` / `deliberately not in this PR` framing for surfaces that had since shipped.

Rewrote each: per-layer headers are now `## <Layer> (#N)`; the empty "Pending downstream" section is gone; the `AnthropicPlanner` framing is restated as the *operator-driven* posture it actually is (same shape as the live-API integration tests in `llm-cost-optimizer` and `llm-eval-harness`); the TS-scaffolding framing is restated as a fact about what's in the tree today.

Also added D-003 (`Planner` three-method interface) and D-004 (replan budget default = 5) bullets to the §Agent loop "Why these decisions" list — both decisions were active per `MEMORY/core_decisions_ai.md` but the doc never cited them.

Vitest lock with 12 tests, four invariants pinned, tamper-verified each. TypeScript-side needed `undefined` guards on regex captures for strict-null typecheck.

**Why this work, this session:** Final of five sister issues in the night sweep. **Open questions / blockers:** none. **Next session:** portfolio-wide architecture-doc lock pattern now has 12-of-12 coverage; sweep complete.

## 2026-05-24 — Issue #25: RetryPolicy backoffMaxMs cap + full-jitter option

**Duration:** ~25 min. **Issue:** [#25](https://github.com/jt-mchorse/agent-orchestration-platform/issues/25). **Branch:** `session/2026-05-24-0403-issue-25`.

`withRetry` computed backoff as `backoffMs * mult^(n-1)` with no cap and no jitter. Two production-realism gaps: high multiplier or high `maxAttempts` let the per-attempt sleep grow unbounded (binary exponential at 10 attempts → ~100s on the 10th), and every concurrent agent slept exactly the same time, producing a synchronized thundering herd against the downstream service on every shared failure.

Added two optional fields to `RetryPolicy`: `backoffMaxMs?: number` clamps the per-attempt sleep at this value after the exponential compute (undefined keeps unbounded growth — byte-identical to today), and `jitter?: "none" | "full"` (default `"none"`) implements the AWS-SDK / Google-SRE-book "full jitter" pattern: `sleep ← random.uniform(0, capped_backoff)`. A new `RandomFn` injection seam (parallel to the existing `SleepFn` seam) lets tests pin jitter for deterministic assertions.

The `RetryAttempt.backoffMs` reported through the `onAttempt` callback is now the actually-slept value — after both cap and jitter — instead of the abstract formula. That matters because the trace event derived from that callback should reflect reality, not what would have been slept under different settings.

Six new tests pin the contract: cap clamps a runaway compute (`backoffMs=100, mult=4, max=500` → slept sequence `[100, 400, 500, 500]`); undefined cap preserves unbounded growth; full jitter with a pinned random sequence draws sleeps in `[0, capped]`; no-options is byte-identical regression guard; the `onAttempt` callback's `backoffMs` matches the actually-slept value (after cap + jitter); cap holds even when jitter factor = 1.0.

**Why this work, this session:** Ninth issue in the night-session multi-issue loop. Second safety gap fix (after `python-async-llm-pipelines` #26 added per-tool timeout). The pattern this session keeps surfacing: every repo had at least one CLI parity or library-safety gap that read cleanly from the source.

**Open questions / blockers:** none — PR ready for review.

**Next session:** Continue to build-sequence #10 (`mcp-server-cookbook`).

## 2026-05-24 — Issue #27: `registry.list()` surfaces `destructiveReason`

**Duration:** ~15 min. **Issue:** [#27](https://github.com/jt-mchorse/agent-orchestration-platform/issues/27). **Branch:** `session/2026-05-24-1541-issue-27`.

`src/tools/types.ts` line 46-47 already documents the intent: `registry.list()` is the self-describing surface, configured this way so policy can't silently drift from tool changes (the same reason D-012 places `retry` on the annotation rather than on an executor-side side-table). But the implementation only returned `{name, description, destructive}` — `destructiveReason`, which `register()` enforces non-null for destructive tools, was hidden behind a `get(name)` round-trip. Callers wanting an "all destructive tools and their effect" view (the approval UI's natural surface, or an MCP-style `list_tools` projection) had to crawl annotations themselves.

Same shape of half-implemented capability as today's `mcp-server-cookbook` #31 — the rich data was populated, the public projection just didn't expose it. The fix is additive: `list()` now returns `{name, description, destructive, destructiveReason: string | null}`. Destructive tools render the registered reason (non-null by register-time guarantee at registry.ts:11-14); non-destructive tools render `null` rather than the invoke-path's `"tool is marked destructive"` fallback, since `list()` describes the tool's intent, not how the invoke path handles missing reasons.

The existing "registers, lists, and invokes tools" test had to be updated to include the new `destructiveReason: null` field on the echo tool — that assertion was the regression-pin for the list shape, and the additive change shifts it by one key. Three new tests cover (a) a destructive tool surfaces its reason, (b) a non-destructive tool surfaces null, (c) a multi-tool registry distinguishes the two correctly.

**Why this work, this session:** Sixth Phase B+C target of a 180-min day session. Same shape of fix as `mcp-server-cookbook` #31 — the data was always there; the public surface just had to forward it. Each repo in today's session has shown the same pattern in its own form: a previous PR shipped the capability one layer down, and the polish PR brings it out to where consumers actually see it.

**Open questions / blockers:** none — PR ready for review.

**Next session:** Continue the day-session loop if time permits. Remaining candidates: TS frontends (`nextjs-streaming-ai-patterns`, `ai-app-integration-tests`) which haven't been touched today, or `vector-search-at-scale` / `rag-production-kit` / `chunking-strategies-lab` for analogous polish gaps.

## 2026-05-25 — Issue #29: withRetry validates RetryPolicy at entry; no more silent clamp
**Duration:** ~30 min · **Branch:** `session/2026-05-24-issue-29`

- `withRetry` at `src/agent/retry.ts:79` did `Math.max(1, policy.maxAttempts)` and accepted everything else (`backoffMs`, `backoffMaxMs`, `backoffMultiplier`) without validation. Three concrete failure modes were silently absorbed: `maxAttempts = 0` reversed the operator's intent (became 1); `maxAttempts = NaN` made the loop never execute and threw `undefined`; `backoffMs < 0` was spec-coerced to `0` by `setTimeout`. `backoffMultiplier < 1.0` produced shrinking-not-growing schedules that contradict the docstring's `1.0 = fixed-interval retry`.
- Added `validatePolicy(policy)` at the entry of `withRetry` — runs before any attempt is made. Each invalid field throws `RangeError` naming the field and value. The old `Math.max(1, ...)` clamp is removed (dead code after validation). The validations match each field's documented contract: `maxAttempts` integer `>= 1`, `backoffMs` finite `>= 0`, `backoffMaxMs` (if defined) finite `>= 0`, `backoffMultiplier` (if defined) finite `>= 1.0`.
- 15 new tests in `test/agent/retry.test.ts` under an issue-#29 `describe` block, organized as `it.each` tables for per-field rejection (`0`, `-1`, `NaN`, `+Infinity`, fractional where relevant) plus boundary acceptance (`1`, `0`, `0`, `1.0`). One test pins "validation runs before `fn()` is invoked even once" so the contract is anchored at the entry rather than drifting inside the loop. The pre-existing `clamps maxAttempts < 1 to a single attempt` test is retired with a comment pointing to the new block. Net +13 tests (15 added, 1 retired, 1 not applicable in this counting). Full suite 198/198 + 4 skipped (was 175 after #27).

**Why this work, this session:** Second Phase B+C target in the 360-min night session. First TypeScript repo to join the contract-tightening sweep that has now landed in 8 Python repos. The TS analogue of Python's `__post_init__` pattern is "validate at function entry, throw `RangeError`" — same posture (no silent degeneracy from operator-supplied numerics), idiomatic surface.

**Open questions / blockers:** none — PR ready for review.

**Next session:** Continue the loop. `mcp-server-cookbook` (build seq #10) is the next TypeScript target; after that `nextjs-streaming-ai-patterns` (#11) and `ai-app-integration-tests` (#12) close out the unvisited-tonight repos.

## 2026-05-26 — Issue #31: ExecutorOptions validation completes the #29 sweep into AgentRun
**Duration:** ~25 min · **Branch:** `session/2026-05-25-2350-issue-31`

- `AgentRun.run()` previously consumed `this.opts.maxReplans ?? DEFAULT_MAX_REPLANS` without any validation, while the sibling `withRetry` flow had `validatePolicy` at entry (#29). Added a `validateOptions(opts)` helper at the bottom of `src/agent/executor.ts` mirroring `validatePolicy` (same file: `retry.ts:88-113`). `AgentRun.run()` calls it before reading `maxReplans`, so misconfig fails loud before any planner / tool / trace activity.
- Closed five silent failure modes — most importantly: `maxReplans=NaN` made `replans >= NaN` always false, so the budget-exhaust abort branch was unreachable. Re-plans looped indefinitely with no `aborted` trace event ever firing. Bool / float / negative / Infinity all produced misleading aborts (`"max_replans_exceeded:<bad>"`) or silently disabled the budget contract.
- 17 new collected test cases in a new "ExecutorOptions validation (#31)" describe block: 11-value `it.each` rejection matrix, 5-value acceptance pin over `[1, 2, 5, 10, 100]`, default-preservation pin (covers both omitted-opts and explicit-empty-opts paths), an ordering pin that asserts `plannerCalls === 0` and `trace.events()` empty after a rejected construct (proving validation fires *before* any other activity), and a RangeError-message-shape regex pin on the field name and value. Full suite 217 passed + 4 pre-existing skipped. Typecheck clean.

**Why this work, this session:** Sixth Phase B+C target in the 360-min night session and the first TypeScript Phase B+C PR of this session (prior five were Python). Picked via build-sequence #9 after `python-async-llm-pipelines#35` (#5). `AgentRun.run` is the sibling entry point to `withRetry`; #29 only tightened the retry side, leaving the executor side as the natural symmetric gap.

**Open questions / blockers:** none — PR ready for review.

**Next session:** Continue the loop. `mcp-server-cookbook` (build #10, TypeScript) is the natural next pickup — same TypeScript validation patterns apply. After that, `nextjs-streaming-ai-patterns` (#11) and `ai-app-integration-tests` (#12).

## 2026-05-26 — Issue #33: Atomic writes — TypeScript parallel of the morning Python arc
**Duration:** ~25 min · **Branch:** `session/2026-05-26-1940-issue-33`

- Two production write sites in this repo (`src/bin/eval-runner.ts:72` for the eval-result JSON; `scripts/render-eval-snapshot.ts:25` for `docs/eval_snapshot.md`) were using `fs.writeFile`. Like Python's `Path.write_text`, that opens the destination with `O_TRUNC` — the bytes only commit on `close()`, so a signal between the open and the close leaves the destination zero-length or partial. The harm shapes are familiar: the eval-result JSON feeds downstream sticky-comment renderers and CI artifacts, and `docs/eval_snapshot.md` is what the README's "Evaluation snapshot" section renders from on GitHub.
- New helper at `src/io/atomic-write.ts:atomicWriteFile(target, data, encoding="utf-8")`, mirroring `servers/filesystem-sandbox/src/atomic_write.ts` from `mcp-server-cookbook#37` — the TypeScript portfolio leader. Both call sites refactored to use it. The eval-runner refactor also dropped the inline `fs.mkdir(resultsDir, ...)` because the helper's own `mkdir` covers parent-directory creation.
- Tests: `test/io/atomic-write.test.ts` adds 6 unit tests on the helper (happy path, parent-dir create, overwrite, three load-bearing failure invariants — destination-absent on rename failure for new files, no leftover `.tmp` siblings, pre-existing-file-unchanged on overwrite failure) plus 2 integration tests: one direct call-shape exercise for the snapshot write, and one static-source assertion that `src/bin/eval-runner.ts` imports `atomicWriteFile` and calls it (no residual `fs.writeFile`). The static-source-assertion shape comes from the portfolio's existing architecture-doc-lock and readme-lock tests; it pins call-site routing without depending on the script's runtime importability (the script's `main()` auto-invokes at module load, so re-importing for monkey-patching would race with real execution).
- D-013 codifies the package-level `src/io/` placement, matching the TypeScript portfolio standard. Full suite 221 → 229, typecheck green.

**Why this work, this session:** Third Phase B target of today's 180-min DAY session. Previous two issues (llm-eval-harness#50 promotion, embedding-model-shootout#37 first-time landing) extended the atomic-write arc in Python. This one extends the same arc in TypeScript by closing the remaining `fs.writeFile` calls in this repo. Portfolio atomic-write coverage now sits at 8 of 12 repos (six morning arc + llm-eval-harness promotion + embedding-model-shootout + this one). Four candidates remain to scan: `nextjs-streaming-ai-patterns`, `python-async-llm-pipelines`, `chunking-strategies-lab`, `vector-search-at-scale`.

**Open questions / blockers:** none — PR ready for review.

**Next session:** Scan the remaining four repos for `Path.write_text` / `fs.writeFile` production write sites. If any have gaps, file an issue and ship a fix the same shape. If all are clean (some may just have no on-disk artifact surface — `python-async-llm-pipelines` is a benchmark-runner, may have none), the portfolio-wide atomic-write arc is genuinely saturated and the next session can pivot to a different harm class (input-trust on external API responses, resource leaks on error paths, or test-determinism guarantees).

## 2026-05-26 — Issue #35: README decision-range upper-bound lock
**Duration:** ~8 min · **Branch:** `session/2026-05-26-2334-issue-35`

- Added `test/readme-decision-range.test.ts` — first TypeScript translation of the Python lock pattern.
- Added `D-002…D-013` citation under `## Architecture`.

**Why this work, this session:** Propagation 8 of 10 of the cross-portfolio drift class. First TS propagation, sets the template for `mcp-server-cookbook`, `nextjs-streaming-ai-patterns`, and `ai-app-integration-tests`.

**Open questions / blockers:** none.
**Next session:** Continue to mcp-server-cookbook.

## 2026-05-27 — Issue #37: CONTRIBUTING.md cadence-wording propagation
**Duration:** ~3 min · **PR:** #38

- Replaced pre-D-008 `~60-minute session cap` line with D-008 (180/360 min, multi-issue loop) and D-004 (Phase A PR auto-merge) wording, matching the bootstrap template post-portfolio-ops#3.

**Why this work, this session:** Iteration in the autonomous NIGHT session propagation arc for portfolio-ops#3.

**Open questions / blockers:** none.

**Next session:** continue portfolio propagation.

## 2026-06-01 — Issue #39: First TypeScript port of the validate pattern
**Duration:** ~22 min · **Branch:** `session/2026-06-01-2335-issue-39`

- Shipped `src/eval/validate.ts` with `validateFixture(path)` and `validateGolden(path)`, walking the JSON in collecting mode and returning a frozen `ValidationReport` with eighteen fixture finding codes and eleven golden finding codes. Full coverage of `fixtures/sample-prs/SCHEMA.md` including `repo_format`, `files_empty`, per-field `pr.*` and `files[*].*` checks, and `patch === null` accepted for binary/large files.
- Shape divergence from the four Python sister ports: `jsonPath` replaces `lineNo` because inputs here are single JSON documents, not JSONL. A dotted path like `pr.number` or `files[0].filename` is what the operator actually needs to locate the problem. Small reasoned divergence, no D-NNN.
- TypeScript strict mode (`exactOptionalPropertyTypes: true`) required conditional spreads when the report's `schemaVersion`/`recommendation` scalars are absent — kept the report's published surface tight without leaking `undefined` into JSON consumers.
- Wired `npm run validate -- <path> [--golden] [--json]` (`src/bin/validate.ts`). Exit codes 0/1/2 uniform with the Python sister validators so consumers can chain validators across the language boundary.
- `test/eval/validate.test.ts` is 29 cases — both shipped fixture/golden pairs validate clean, accumulating-multi-finding (no fail-fast), one positive per major finding code, frozen shape, renderer round-trip, and five CLI end-to-end cases via `npx tsx` subprocess.
- `docs/architecture.md` Eval suite section now enumerates four modules (validate is the fourth, annotated with #39 and cross-referenced to the four sister-repo PRs). README "Quickstart" gains a `npm run validate` block. `test/architecture-doc.test.ts` `KNOWN_SHIPPED_ISSUES` and its hard-pin extended to include #39.
- Live-tested against both shipped fixture/golden pairs: exit 0 in one pass with `schema_version=1` / `recommendation=approve_with_comments`. Full suite 255 / 255 pass (4 skipped, existing pattern), typecheck clean.

**Why this work, this session:** Fourth iteration of the day-session loop. The validate pattern had propagated to four Python repos this week, and the fail-fast `JSON.parse` shape at `src/eval/runner.ts` L50-51 and L125-126 was the most natural TypeScript port target — `fixtures/sample-prs/SCHEMA.md` is a rich spec that maps 1:1 to a collecting-mode lint. Crossing the language boundary is its own form of pattern validation.

**Open questions / blockers:** None — ready for review.

**Next session:** Continue the day-session loop. Remaining untouched-since-2026-05-27 candidates: `mcp-server-cookbook` (next in TS build sequence; check for similar fixture-validation gaps), `nextjs-streaming-ai-patterns`, `ai-app-integration-tests`. `vector-search-at-scale` has no obvious validate analog (single-JSON results files, no JSONL).

## 2026-06-17 — Issue #41: Workflow YAML-parseability lock (TS port)
**Duration:** ~18 min · **Branch:** `session/2026-06-17-1916-issue-41`

Added `test/workflows-yaml-parseable.test.ts` (vitest), pulling
`js-yaml@^4.2.0` and `@types/js-yaml@^4.0.9` into `devDependencies`.
The test enumerates `.github/workflows/*.yml` at module scope and
registers two `it` blocks per file (parse + non-empty `jobs:`) plus
one smoke check that ≥1 file exists. 5 tests today across `ci.yml`
and `eval.yml`.

**Why this work, this session:** First TypeScript hop of the
`portfolio-ops#30` propagation arc — same inverse safety net that
closed the 21-day silent CI outage in `portfolio-ops#27`. Three
Python sisters already shipped (`llm-eval-harness#61`,
`rag-production-kit#53`, `chunking-strategies-lab#40`); this is the
TS port and the pattern that the remaining TS repo
(`mcp-server-cookbook`) will follow.

**Open questions / blockers:** none — `npm run typecheck` clean,
`npm test` 255 → 260 passed locally; PR #42 open and waiting for CI.

**Next session:** continue propagation to the remaining 8 repos.

## 2026-06-18 — Issue #43: timeout-minutes guard + lock test
**Duration:** ~15 min · **Branch:** `session/2026-06-18-0331-issue-43`

- Added `timeout-minutes` to every job in `ci.yml` (15 / 15 / 20 / 15) and `eval.yml` (15).
- Added `test/workflows-timeout-minutes.test.ts` — 16 new tests (1 smoke + 5 jobs × 3 invariants).

**Why this work, this session:** eighth hop in the portfolio-wide timeout-minutes propagation arc; second TypeScript hop after `nextjs-streaming-ai-patterns#37`.

**Open questions / blockers:** none.

**Next session:** continue propagation. Three repos remain: mcp-server-cookbook (TS), ai-app-integration-tests (TS), portfolio-ops itself.

## 2026-06-18 — Issue #45: concurrency guard + lock test
**Duration:** ~12 min · **Branch:** `session/2026-06-18-1533-issue-45`

- Added top-level `concurrency:` to `ci.yml` and `eval.yml` (distinct
  groups so they don't cancel each other on the same ref).
- Wrote `test/workflows-concurrency.test.ts` — vitest + js-yaml,
  modeled on the nextjs-streaming-ai-patterns template (#38).

**Why this work, this session:** tenth per-repo hop in the
concurrency-lock arc; second TypeScript hop. Audit fingerprint shipped
in portfolio-ops #41 surfaces every workflow missing the lock.

**Open questions / blockers:** none. Vitest 283 → 287.

**Next session:** continue propagation to remaining 2 repos
(mcp-server-cookbook + portfolio-ops itself).

## 2026-06-22 — Issue #47: eval — score matching empty findings as F1=1.0, not 0
**Duration:** ~20 min · **Branch:** `session/2026-06-22-1201-issue-47`

- Found during Phase A (Explore subagent across executor/planner/score/runner after I'd cleared retry.ts): `scoreReview` returned `findings_f1 = 0` when both the agent and golden review had zero findings — a correct "no issues on a clean PR" agreement. That penalized a perfect clean review by the full 0.4 findings weight (composite 0.6 instead of 1.0). The same file already treats the empty-empty case as 1.0 in `jaccard()` and `summary_length_ratio()`; findings F1 was the inconsistent one.
- Fix: special-case both-empty → precision/recall/F1 = 1.0. Asymmetric cases unchanged (hallucinated or missed findings still score F1 0).
- 1 new test; verified it fails on the pre-fix code. Suite 283 → 284 (4 pg-integration skipped locally), tsc clean. PR #48 ready.

**Why this work, this session:** the repo's only open work was a one-way-blocked anchor issue; this was a real, high-confidence inverted-metric bug in the eval scorer, found by reading the scoring path. Strictly higher value than a synthetic fill.

**Open questions / blockers:** none.

**Next session:** retry/executor/planner/score are well-hardened now. Remaining surface to audit if needed: `trace/pg-store.ts` event ordering and the `mcp-server/` subdir.

## 2026-06-23 — Issue #49: MCP repo-name sanitizer whitelisted backslash
**Duration:** ~15 min · **Branch:** `session/2026-06-23-0338-issue-49`

- Fixed an input-validation hole in `decisionsFilePath`. Its allow-list regex `/[^A-Za-z0-9_.\\-]/` had a literal backslash inside the character class (the `\\` was meant to escape the trailing `-`, which needs no escape), so backslash was whitelisted. A backslash-bearing repo name — e.g. a Windows-style `..\..\secret` — passed the sanitizer and flowed into `path.join`, a path-separator escape and a contract violation (the existing test rejects `/` and `../`).
- Dropped the stray backslash. Valid hyphen/dot/underscore slugs still resolve; backslash is now rejected. Added backslash-rejection and valid-slug tests. Red pre-fix, green post-fix. Suite 285 → 286, tsc clean.

**Why this work, this session:** found by the night session's Phase A dogfood wave; `decisionsFilePath` is the trust boundary for the `get_repo_core_decisions` MCP tool, whose `repo` arg is untrusted (MCP client / LLM caller). This tightens the guard to its documented contract — unambiguous, unlike the mcp-server-cookbook #54/#55 decision-revisit guards that need a human severity call.

**Open questions / blockers:** none.

**Next session:** `search-repo.ts` `truncated` reporting semantics were flagged as debatable and left out of scope.

---
## 2026-06-23 — Issue #51: search_repo falsely reported truncated at the exact-fill boundary
**Duration:** ~15 min · **Branch:** `session/2026-06-23-0420-issue-51`

- Fixed an off-by-one in `searchRepoTool`. It set `truncated: true` the instant `matches.length >= maxResults`, right after a push — even when that match was the last available. So a result set that exactly fills `maxResults` falsely claimed truncation, corrupting the signal the planner/UI use to decide whether to paginate or widen a query.
- Now collects one match past the cap (`>`, not `>=`) and slices the surplus, so `truncated` reflects real overflow. Added a robust exact-fill test. Red pre-fix, green post-fix. Suite green, tsc clean. (Confirms the lead a prior session deferred as "debatable".)

**Why this work, this session:** found by a different-angle second pass in the night session's Phase A dogfood wave; a real correctness bug on a registered planner-invokable tool's documented `truncated` contract.

**Open questions / blockers:** none.

**Next session:** none specific to search_repo.

## 2026-06-24 — Issue #53: PgStore replay left started_at stale (ON CONFLICT UPDATE omitted it)
**Duration:** ~30 min · **Branch:** `session/2026-06-23-2322-issue-53`

- `PgStore.writeRun` computed `started_at` from the input events but its `ON CONFLICT (run_id) DO UPDATE SET` clause updated every sibling field (`finalized_at`, `status`, cost/token totals, `recommendation`, `summary`) *except* `started_at`. So a replay of the same `run_id` carrying a later `run_started` ts left the persisted `started_at` stale — diverging from `MemoryStore.writeRun`, which recomputes it on every write, and drifting the `listRuns ORDER BY started_at DESC` ordering between the two stores.
- Fix: one-line addition of `started_at = EXCLUDED.started_at,` to the UPDATE clause, mirroring the sibling fields. Added a `DATABASE_URL`-gated pg-integration test that writes a run at ts=T1, replays the same `run_id` at ts=T2, and asserts `getRun().started_at` reflects T2 (parity with `MemoryStore`).
- **Verification limitation (honest):** I could not stand up local Postgres — the Docker daemon started fine, but the `postgres:16-alpine` Docker Hub pull stalled at zero bytes for >10 min (a registry/network issue on this machine), so the local autonomous run can't execute the gated test. Verified instead: `tsc --noEmit` clean, full vitest 287 passed / 5 skipped (the pg tests, now including the new one — confirming it's registered and gated). The end-to-end round-trip proof is the `pg-integration` CI job (`ci.yml`), which runs on every PR, brings up the postgres service, applies `init.sql`, and runs `npm test -- test/trace/pg-store.test.ts` with `DATABASE_URL` set. Without the fix that test asserts `started_at == T2` against an upsert that leaves it at T1, so it fails — the inverse is self-evident.

**Why this work, this session:** a real, pre-filed `priority:med` consistency bug; the two priority-tier repos worked earlier this session (`llm-eval-harness` #85, `llm-cost-optimizer` #83) were dogfood finds, and `rag-production-kit` was too hardened to surface a clean high-reachability bug quickly, so clearing a legitimate backlog item was the next-best value.

**Open questions / blockers:** none — the fix is correct by inspection (a missing upsert field) and the pg-integration CI job provides the live-Postgres execution proof on the PR.

**Next session:** a shared `MemoryStore`/`PgStore` parity harness (run both through one rewrite matrix) would lock the broader invariant; deferred as a possible follow-up.

---
## 2026-06-24 — Issue #55: fixture validator accepted negative count fields
**Duration:** ~20 min · **Branch:** `session/2026-06-24-0432-issue-55`

- `_requireFiniteInteger` checked number/finite/integer but not non-negativity, so a fixture with a negative `pr.number`/`additions`/`deletions`/`changed_files` or file-level count validated clean and flowed through `validateFixture` (the gate before `evaluateAll`) into the runner.
- Added a `value < 0` check raising a distinct `<prefix>.<field>_negative` finding, kept separate from `_wrong_type`. Matches the fail-loud entry-validation arc in retry.ts (#29) and executor.ts (#31).
- 5 new tests (negative pr.number/additions/file count, wrong_type-not-negative for a float, zero-count boundary accepted). Red via `git stash`, green after. tsc clean, vitest 287 → 292.

**Why this work, this session:** agent-orchestration-platform was the last unexamined non-tier repo this run; retry/executor/score/context/search/pg-store were saturated, so a dogfood sweep of the eval validator surfaced this.

**Open questions / blockers:** Housekeeping for JT — there's a pre-existing stray full clone of the `ai-app-integration-tests` repo nested inside the `agent-orchestration-platform` working copy (`repos/agent-orchestration-platform/ai-app-integration-tests/`, dated Jun 23 12:32, predates this session). A prior session likely ran `git clone` from the wrong CWD. It's untracked and not gitignored; left in place (not mine to delete) — recommend removing it so a future `git add -A` can't accidentally commit a nested repo.

**Next session:** planner.ts / executor.ts internals and the tools/ modules remain the dogfood frontier here.

---
## 2026-06-25 — Issue #57: skip non-finite/negative costs in aggregateCost
**Duration:** ~18 min · **Branch:** `session/2026-06-25-2353-issue-57`

- `aggregateCost` guarded each cost field with `typeof x === "number"`, but `typeof NaN === "number"` is `true` (as are `Infinity` and negatives), so a single corrupt observation made `x += NaN` poison the entire run's aggregate — which is persisted to Postgres and rendered on the run-detail screen. The guard's evident purpose was to count only real cost numbers and skip absent ones.
- Fix: an `isCountableCost` type guard (`Number.isFinite(x) && x >= 0`) skips a corrupt value the same way an absent field is skipped — a partial total, never a corrupt one. Matches the repo's finite-and-non-negative contract (`RetryPolicy.backoffMs`, the #56 negative-fixture-count guard) while keeping the aggregator's robust "skip what you can't trust" posture. Five tests (NaN/Inf/-Inf/negative per-observation + per-field drop); red-green verified (all 5 fail without the fix). Full vitest green (297 passed), `tsc --noEmit` clean.

**Why this work, this session:** fifth issue of a multi-issue DAY session. With the priority-tier and several non-tier repos already mined, a strict defensive-gap sweep of agent-orchestration-platform surfaced the cost aggregator's `typeof` hole — the one cost/number seam not yet covered by the repo's finite/non-negative hardening arc.

**Open questions / blockers:** none. (Housekeeping: the pre-existing stray nested `ai-app-integration-tests/` clone in the repo root is still present, untracked; already flagged by a prior session, left in place.)

**Next session:** the trace cost path now rejects corrupt numbers at aggregation; a follow-up could fail-loud at the cost-emission seam in the executor if upstream wants to reject corrupt costs earlier.

## 2026-06-27 — Issue #61: read-file-at-ref drops added lines starting with ++
**Duration:** ~20 min · **Branch:** `session/2026-06-27-0043-issue-61`

- `reconstructAddedFileFromPatch` skipped lines starting with `+++` or `---` to ignore unified-diff file headers. But GitHub's per-file `patch` field carries only hunk bodies (starts at `@@`) and never includes those headers — verified: 0 header-like lines across all 58 fixture patches. So the guard never fired legitimately and only misfired on a genuine added content line whose text starts with `++` (source `++flagged` → patch `+++flagged`), silently dropping it. Realistic triggers: C/Java `++i;`, markdown `++ins++`, a checked-in diff file.
- Fixed by removing the header guard (keeping the `@@` hunk-header skip) and exporting the pure helper for unit testing. 4 unit tests (++ line survives, -- line survives, normal added file, null patch). Suite 298 → 302; typecheck clean (this repo's CI has no lint/readme gate).

**Why this work, this session:** tenth issue of a multi-issue DAY run, and a deliberate **second** dogfood pass on agent-orchestration-platform. The first pass (retry/executor/planner/score) came back clean; this pass focused on the trace store and tools and found the read-file-at-ref bug — a reminder that a second pass with a different module focus surfaces what the first missed.

**Open questions / blockers:** none. Runner-up unfiled: `findStickyCommentId` stops after 10 comment pages (misses a sticky comment beyond ~1000 comments) — appears to be an intentional bound.

**Next session:** the portfolio is heavily covered — this run closed 10 issues. Future yield likely depends on new trending issues or deeper second-pass audits.

## 2026-06-27 — Issue #63: align post_review_comment enum to the canonical Review type
**Duration:** ~25 min · **Branch:** `session/2026-06-27-0344-issue-63`

- `post_review_comment`'s input schema declared the recommendation enum space-separated (`"request changes" | "approve with comments" | "approve"`), but the canonical `Review["recommendation"]` type — and the planner, eval runner/validator, trace-server, and UI CSS classes — all use underscores. Since this is the HITL tool that posts a synthesized `Review`, feeding the review's recommendation in failed zod validation for two of the three values. Reproduced: `approve_with_comments` and `request_changes` → REJECTED; only the `approve with comments` spelling nothing emits was accepted.
- Aligned the sole outlier to `["request_changes", "approve_with_comments", "approve"]`, updated the two `test/approvals.test.ts` lines that had locked the wrong contract, fixed the `docs/use-case.md` prose + a `planner.ts` doc comment, and added an `it.each` round-trip test pinning acceptance of every `Review["recommendation"]` member. `npm test` 302 → 305, tsc clean.

**Why this work, this session:** seventh issue of a multi-issue NIGHT run; a medium-high-confidence internal-contract inconsistency where the canonical `Review` type is the single source of truth and one outlier diverged.

**Open questions / blockers:** none.

**Next session:** the recommendation spelling is now uniform repo-wide; the live GitHub posting path remains un-wired (unchanged).

## 2026-06-27 — Issue #65: Postgres trace store dropped ToolError messages
**Duration:** ~25 min · **Branch:** `session/2026-06-27-1546-issue-65`

- `ToolError extends Error`, and `Error` sets `message` as a non-enumerable own property, so `JSON.stringify` omits it. `PgStore.writeRun` persists each event via `JSON.stringify(payloadOf(ev))`, so every `ToolError` on the Postgres path — error observations, retries, fallbacks, and nested `re_plan_triggered.reason.error` — round-tripped with `message === undefined`, and the run-detail UI rendered `error: <kind> — undefined`. The in-memory store was unaffected, so the two stores silently diverged on exactly the observability surface the trace store exists for.
- Added `ToolError.toJSON()` returning `{ name, kind, toolName, message }` (honored recursively by `JSON.stringify`) and hermetic round-trip regression tests. Negative-checked: all three fail pre-fix.

**Why this work, this session:** fifth find of a multi-issue DAY run, from the second Phase A dogfood sweep over the non-tier repos.

**Open questions / blockers:** none — but I noticed a stray nested clone of `ai-app-integration-tests` inside this repo's root (dated Jun 23, a misplaced clone from a prior session; clean, on main, fully pushed). Left in place and flagged for JT to remove; it risks being accidentally staged by a future `git add -A`.

**Next session:** ToolError now serializes losslessly; the PgStore/MemoryStore read-back still differs in that PgStore returns plain objects rather than reconstructed Error instances (pre-existing, out of scope).

## 2026-06-27 — Issue #67: MCP decisionsFilePath path-traversal sanitizer bypass
**Duration:** ~15 min · **Branch:** `session/2026-06-27-1941-issue-67`

- `decisionsFilePath` (the MCP portfolio-context trust boundary) strips chars outside `[A-Za-z0-9_.-]` and rejects `repo` if anything was stripped — but `.` and `-` are allow-listed, so a bare `.` or `..` survived unchanged and slipped past the check. `path.join` then collapsed the `..`, escaping the `repos/` jail (`repos/../MEMORY/...` → `<root>/MEMORY/...`). The sibling tests covered `../etc`/`a/b`/backslash forms (all contain a stripped char) but never a bare `..`.
- Fixed with a fail-closed guard rejecting `repo === '.' || repo === '..'`. Strictly more restrictive — a literal `...` directory and a `.hidden` slug still resolve. Reproduced firsthand via a throwaway vitest spec; lock test fails on pre-fix code.

**Why this work, this session:** fourth issue of a multi-issue DAY run; surfaced by a second Phase A dogfood batch after the priority tier was largely exhausted. Vector-search, chunking, embedding-shootout, python-async, and ai-app-integration-tests all came back clean — the portfolio is deeply hardened.

**Open questions / blockers:** none. Security-relevant but bounded; flagged for JT in the PR. Also noted (deferred, non-hermetic): a `MemoryStore.listRuns` vs `PgStore` collation tie-break divergence that needs a live Postgres to prove.

**Next session:** the stray untracked `ai-app-integration-tests/` nested clone at this repo's root (flagged previously) is still present — safe to remove.

## 2026-06-27 — Issue #69: denied approval silently bypassed by the fallback path
**Duration:** ~25 min · **Branch:** `session/2026-06-27-2333-issue-69`

- The executor's `fallbackTo` recovery treated `approval_denied`/`approval_missing` like an ordinary tool failure, so a denied destructive action (or one with no approvals provider wired) was silently re-run via the fallback tool — bypassing the human-in-the-loop checkpoint. Found via a Phase A dogfood sweep and independently reproduced before filing.
- Fixed by short-circuiting approval-class errors to an error observation before the fallback lookup, so the denial flows to the existing replan path (mirrors the retry layer, which already excludes those kinds). Added two locking tests.
- Suite 309 → 311, typecheck clean.

**Why this work, this session:** It was the only real, reproducible bug surfaced across 8 deep dogfood sweeps — the rest of the portfolio is saturated/hardened. A HITL bypass on destructive actions is high-value.

**Open questions / blockers:** none.

**Next session:** Portfolio is heavily saturated for autonomous bug work; remaining open issues are JT-decision (`decision-revisit`) or demo-video captures.

## 2026-06-28 — Issue #71: fixture validator accepted pr.number=0 against its own >=1 contract
**Duration:** ~20 min · **Branch:** `session/2026-06-28-0346-issue-71`

- `_requireFiniteInteger` guarded only `value < 0`, so `pr.number: 0` passed the pre-flight fixture lint despite the helper's comment stating `pr.number (>= 1)`. `fetch_pr` types `number` as `.positive()`, so a 0 fixture passed `validate` then threw at eval time — defeating the lint's whole purpose.
- Fixed by adding an optional `min` (default 0) with an `_out_of_range` branch after the existing `_negative` branch; `pr.number` validates with `min=1`. Strictly safer (only rejects input the eval already rejects); negative still yields `_negative` (#55 preserved). +3 tests; CLI repro now exits 1; full suite green.
- Found via the second Phase A dogfood wave (the other four repos — llm-cost-optimizer, embedding-model-shootout, vector-search-at-scale, python-async-llm-pipelines — came back clean/well-hardened).

**Why this work, this session:** the one solid finding from the second dogfood wave; a real contract gap on the eval pre-flight lint.

**Open questions / blockers:** none.

**Next session:** —

## 2026-06-28 — Issue #73: a malformed .json fixture crashed the whole search
**Duration:** ~20 min · **Branch:** `session/2026-06-28-1619-issue-73`

- `searchRepoTool.run` walks every `.json` in `fixturesDir` and is written to tolerate non-fixtures (`if (!parsed.success) continue`). But `JSON.parse(raw)` ran *outside* the `safeParse` guard, and `safeParse` only catches Zod mismatches — not a `SyntaxError`. So one corrupt/non-fixture `.json` in the directory threw a raw `SyntaxError` that propagated through `registry.invoke` and, not being a `ToolError`, was re-raised by the executor as a programmer bug — crashing the entire agent run on a query that wouldn't even have matched that fixture's repo.
- Fixed by decoding under `try/catch` and `continue`ing on failure, treating a JSON parse error exactly like the schema-mismatch skip two lines below. Added a vitest regression test using a temp fixtures dir (malformed + valid file) that asserts the search resolves with the valid match; proven to fail pre-fix with the SyntaxError. Full suite 315 passed (5 skipped), typecheck clean.

**Why this work, this session:** sixth substantive issue of a multi-issue DAY run and the first in a TypeScript repo (after four Python dogfood finds). A real robustness defect: a single stray file in the walked directory takes down unrelated agent runs, defeating the per-file tolerance the loop was written to provide.

**Open questions / blockers:** none.

**Next session:** continue the loop if time remains.

## 2026-06-29 — Issue #75: README trace-server port was 5180, real default is 8766
**Duration:** ~8 min · **Branch:** `session/2026-06-29-0357-readme-trace-port`

- README:80 told operators the trace viewer is at `localhost:5180`, but `npm run trace:server` binds 8766 (`trace-server.ts:121`), and `scripts/capture_demo.sh` agrees (default 8766). `5180` appeared nowhere else — an orphaned wrong value sending the quickstart to a dead port.
- README-only fix to the real default port.

**Why this work, this session:** ninth issue of the night run, from the parallel doc-contract subagent sweep (completing the prompt-regression #91 / llm-eval #118 / agent-orch #75 batch).

**Open questions / blockers:** none.

**Next session:** the trace-server quickstart URL matches the shipped default port and the demo script.

## 2026-06-29 — Issue #77: read_file_at_ref crashed the whole run on a corrupt .json in fixturesDir (unguarded twin of #73)
**Duration:** ~20 min · **Branch:** `session/2026-06-29-2339-issue-77`

- `tryReconstructFromAnyFixture` (`src/tools/read-file-at-ref.ts:86`) decoded each `.json` in `fixturesDir` with `fixtureLiteSchema.safeParse(JSON.parse(raw))` — the `JSON.parse` runs *outside* the `safeParse` guard, which only catches Zod mismatches, not a `SyntaxError`. So one corrupt/non-fixture `.json` in the walked directory threw a raw `SyntaxError` (not a `ToolError`), which propagated through `registry.invoke` and was re-raised by the executor, crashing the whole `AgentRun.run()` — even when the requested file is reconstructable from a perfectly good sibling fixture. The byte-for-byte unguarded twin of #73 (`search-repo.ts`).
- Reproduced firsthand with a throwaway vitest test (`mkdtemp` dir holding a `broken.json` + a valid added-file fixture): pre-fix `readFileAtRefTool.run` threw `SyntaxError` instead of reconstructing. Fixed by mirroring the #73 fix exactly — decode under `try/catch`, `continue` on `SyntaxError`, then `safeParse`. Lock test mirrors the #73 `search-repo` test and was confirmed failing on pre-fix code. Suite 315 → 316, `tsc --noEmit` clean.

**Why this work, this session:** third substantive issue of a multi-issue DAY run (after `llm-eval-harness` #122 and `rag-production-kit` #102). The five priority-tier repos were exhausted for this run, so rotated to non-tier `agent-orchestration-platform`; a dogfood hunter found this genuine #73-class bug, verified firsthand before acting.

**Open questions / blockers:** `run-check.ts:72` has the same `JSON.parse`-outside-`safeParse`, but it reads one deterministic fixture path (not a directory walk), so a corrupt fixture there only fails the matching request — filed as a separate low-priority follow-up candidate rather than scope-creeping this fix.

**Next session:** continue the loop; portfolio is deeply saturated (this run's dogfood sweep found 5 other repos clean).

## 2026-06-30 — Issue #79: run_check crashed the whole run on a corrupt checks fixture (single-path twin of #73/#77)
**Duration:** ~20 min · **Branch:** `session/2026-06-30-0310-issue-79`

- `run-check.ts:72` decoded its checks fixture with `fixtureSchema.safeParse(JSON.parse(raw))` — `JSON.parse` runs *outside* the `safeParse` guard (which only catches Zod mismatches, not a `SyntaxError`). So a malformed `.json` at the single deterministic checks path threw a raw `SyntaxError`; `executor.ts:135` re-raises any non-`ToolError` as a run crash (it only catches `ToolError` as a per-step error outcome), so one corrupt fixture poisoned the whole `AgentRun`. The last of the three `JSON.parse`-outside-`safeParse` sites (after #73 `search-repo`, #77 `read-file-at-ref`).
- Fixed by decoding under `try/catch` and mapping the `SyntaxError` to the **same** `ToolError("run_check", "internal", …)` the adjacent schema-mismatch path already raises — **not** `missing_fixture`. The distinction is deliberate: `readFile` already succeeded, so the file exists and only its *content* is corrupt (the corrupt-fixture case), whereas `missing_fixture` means "no fixture at all". A truncated/corrupt recording must surface as an error, not masquerade as "this ref has no checks". This also differs from #73/#77's `continue`-skip resolution because those walk a directory (a bad file is skipped in favor of others), while `run_check` reads one deterministic path — so the correct parallel is "treat malformed JSON identically to schema mismatch", which in this file already throws `ToolError("internal")`.
- Lock test writes `"{ not valid json"` at the checks path and asserts a `ToolError` (kind `internal`), not a raw `SyntaxError`; confirmed failing on pre-fix code via `git stash` (inverse safety net). Suite 316 → 317 passing, `tsc --noEmit` clean.

**Why this work, this session:** first substantive issue of a NIGHT multi-issue run. The priority tier had no actionable unblocked code work (llm-cost-optimizer #97 is a JT-blocked decision-revisit; the rest are demo-video captures), so D-007 fall-through to non-tier `agent-orchestration-platform`, which had a concrete, pre-filed #73-class bug.

**Open questions / blockers:** none — this closes the JSON.parse-guard arc across all three sites.

**Next session:** continue the loop; portfolio is deeply saturated.

## 2026-07-01 — Issue #81: fetch_pr was the fourth directory-walker missed by the JSON.parse-guard arc
**Duration:** ~25 min · **Branch:** `session/2026-07-01-0340-issue-81`

- A prior session recorded that the `JSON.parse`-guard arc was "closed across all three sites" (search-repo #73, read-file-at-ref, run-check #79) — but `fetch_pr` is a *fourth* directory-walking fixture tool, and it still had a bare `prFixtureSchema.safeParse(JSON.parse(raw))`. A corrupt/non-fixture `.json` in the fixtures dir threw a raw `SyntaxError` (not a `ToolError`); the executor re-raises non-`ToolError` throws, so it aborted the whole run — with the valid target fixture present but unreached because the corrupt file sorted first. `fetch_pr` is the entry step of every eval, so the blast radius is large (filed priority:high).
- Surfaced by a dogfood hunter and reproduced myself (a throwaway vitest test: `search_repo` skipped the corrupt sibling, `fetch_pr` threw `SyntaxError`). Fixed by mirroring `search-repo.ts` — decode under try/catch, `continue` past bad files. +1 lock test (corrupt file sorts first). Suite 317 → 318, typecheck clean.

**Why this work, this session:** portfolio is deeply saturated. Two parallel dogfood hunt rounds (6 agent hunts + 3 self-hunts) came back NO_BUG_FOUND except this and the llm-eval-harness #130 pipe-escape — both confirmed real by my own repro and shipped.

**Open questions / blockers:** none — ready for review.

**Next session:** the four fixture-walkers now share the guard; a lightweight cross-tool lock test could prevent a fifth walker regressing.

## 2026-07-01 — Issue #83: unregistered primary step tool crashed the run instead of replanning
**Duration:** ~25 min · **Branch:** `session/2026-07-01-1548-issue-83`

- The executor's documented recovery contract (`docs/architecture.md`) says an unregistered tool name must surface as an `internal` `ToolError` observation the planner can replan around, not crash the run. That held for a misconfigured `fallbackTo` (`fallbackFor`) but **not** for the primary step tool: `invokeWithRetry`'s `registry.get(step.tool)` throws a plain `Error` for an unregistered name, which the catch re-raises as a "programmer bug", aborting `AgentRun.run` before `finalize()` — no review, no replan, no terminal trace event. `step.tool` is planner-supplied (LLM-generated in `AnthropicPlanner`), so a hallucinated/typo'd name is exactly the recoverable-misconfiguration case. Reproduced firsthand before fixing.
- Fixed with an early guard at the top of `runStepWithRetryAndFallback`: an unregistered primary tool returns a `ToolError` observation that routes through the existing replan machinery. The guard belongs there, not in `invokeWithRetry`, because the catch would otherwise call `fallbackFor(primaryName)` whose own `registry.get` re-throws the same plain Error (double crash). Extended the architecture-doc contract to name the primary path. +1 test (fails pre-fix); the existing "registered tool throws a plain Error still re-raises" behavior is unchanged. Suite 318 → 319, typecheck clean. Filed `priority:high` (crash-the-whole-run on untrusted LLM output, same class as #81).

**Why this work, this session:** third issue of the DAY run, reached via a final bounded 2-repo TS sweep (agent-orchestration-platform + nextjs). The nextjs hunter returned NO_BUG after exhaustive partial-JSON/SSE fuzzing; the agent-orch hunter surfaced this contract asymmetry.

**Open questions / blockers:** none — ready for review.

**Next session:** continue the loop; portfolio saturation is deep (this run found 4 real bugs across ~13 hunts).

## 2026-07-02 — Issue #85: CLI approval provider hangs on the 2nd approval (~25 min)

**What got done.** `readSingleLine` in `src/agent/cli-approval.ts` kept a per-call local buffer and threw away everything after the first newline. But a single `createCliApprovalProvider` is called once per destructive tool in a run, all sharing one stdin stream, and Node can deliver several buffered lines in one `data` chunk (piped stdin, fast typist). So the first approval consumed the whole chunk, dropped the residual, and the next approval blocked forever on a newline that had already arrived — a human-in-the-loop deadlock plus silent loss of the operator's answer. Fixed by hoisting a persistent carry buffer into the provider closure: `readSingleLine` resolves from an already-buffered line first, keeps the bytes after the newline as carry, and clears on stream end. Added a regression test (two answers in one chunk on a shared `PassThrough`) that TIMEOUTs pre-fix and passes post-fix. Full vitest suite green (320 passed, 5 skipped live-DB), typecheck clean; the public signature is unchanged.

**Why prioritized.** Fourth issue of the day run, from the final pair of dogfood hunts after the priority tier was exhausted. The Python filesystem-sandbox MCP server came up clean under a thorough sandbox-escape probe; the TS orchestration platform surfaced this. Filed priority:high because it's a deadlock plus data loss on the safety-critical approval path, same robustness-contract precedent as #81/#83. Reproduced firsthand before filing and fixing.

**Open questions / blockers.** None. A larger refactor to a shared readline interface was deferred; the carry-buffer fix is the minimal correct change.

## 2026-07-04 — Issue #87: architecture-doc symbol-resolution lock (missed portfolio-ops #55 TS repo)
**Duration:** ~40 min · **Branch:** `session/2026-07-04-0339-issue-87` · **PR:** #88

- This repo was a hidden gap in portfolio-ops #55's TS-side propagation: an early #55 comment listed it among the repos to do, but the final status table dropped it, so it never got the symbol lock (unlike nextjs #77, mcp #83, ai-app #73). Found it by checking each TS repo's arch-doc test for a symbol axis after finishing the three listed ones — this one had only the four original invariants.
- Added a symbol-resolution invariant. This doc has the richest symbol vocabulary of any TS repo (~33 backtick identifiers), so the ground truth had to include **method declarations**, not just top-level ones — the doc names store/planner/executor methods (`getRun`, `writeRun`, `initialPlan`, `runStepWithRetryAndFallback`). Three hard-pinned exception sets carry the rest: `EXTERNAL_SYMBOLS` (npm `optionalDependencies`), `PLANNED_SYMBOLS` (`AnthropicPlanner` — the documented-future planner, verified via source comments, not drift), `DOC_FIELDS` (`toolName`, `fallbackTo`). All 33 classify (28 declarations/methods, 5 pinned); vitest 328 green, tsc clean.

**Why this work, this session:** fifth iteration of the NIGHT loop; a genuine #55 gap discovered by auditing beyond the tracked list. High value — the largest doc surface, previously unlocked.

**Open questions / blockers:** none — ready for review. Two local gotchas noted for next time: this repo uses `noUncheckedIndexedAccess` (regex `m[1]` needs `!`), and has no lint step (CI gates are typecheck + vitest only).

**Next session:** portfolio-ops #55 TS side is now truly complete across four repos; close #55 once #77/#83/#73/#88 merge.

## 2026-07-04 — Issue #89: GFM table pipe-escaping in the eval PR comment
**Duration:** ~25 min · **Branch:** `session/2026-07-04-1516-issue-89` · **PR:** #90

- `escape()` in `src/eval/comment.ts` HTML-escaped `&`/`<`/`>` for the sticky eval comment's HTML context but never escaped the GFM table-cell delimiter `|`. A fixture's `fixture_id` is an unconstrained `string`, so an id like `lang=py|framework=next` split into an extra table column and corrupted the whole rendered eval-comment table's alignment on a PR. Backticks don't protect a literal `|` — GitHub splits cells on unescaped pipes before parsing inline-code spans. Extended `escape()` to also replace `|` → `\|` (both its call sites are table cells) and added a regression test that a piped `fixture_id` keeps the data row's column count equal to the header's. Reproduced live before the fix: 8 fields vs the header's 7.
- The recommendation cells are enum-typed today, so they can't carry a pipe in well-typed code (a test asserting a piped recommendation failed strict `tsc` and was dropped); they still flow through the same helper, so they're covered defensively. `npm run typecheck` + `npm test` (329 passing) green.

**Why this work, this session:** Portfolio is deeply saturated — zero `priority:high` issues anywhere, no freshness floor crossed, and the two open `priority:med` issues (llm-cost-optimizer #97, vector-search #71) are both JT-decision one-way blockers already deferred twice. A thorough manual review plus a subagent bug-hunt of priority-tier `llm-cost-optimizer` came up empty (it's airtight). Pivoted to the recurring, proven dogfood grep for table-row emitters interpolating free-form strings; it surfaced this repo as the one TS emitter the portfolio-wide pipe-escaping sweep (#130/#134/#79/#100) had missed.

**Open questions / blockers:** none — ready for review.

**Next in this session's loop:** rotate to the next priority-tier repo per selection; the pipe-escaping class is now swept across all emitters found.

## 2026-07-05 — Issue #91: read_file_at_ref searches all fixtures for an added entry (~15 min)

**What got done.** `tryReconstructFromAnyFixture` in `src/tools/read-file-at-ref.ts` loops over every replay fixture to reconstruct a file's added-side content, but it aborted the whole search with `return null` the moment it found the file in a non-`added` state. Because a PR file's status is relative to its base and the loop matches fixtures on `pr.head === ref` only, the same file at the same head ref can be `modified` vs one base and `added` vs another; if the modified fixture was visited first, the tool threw `not_found` even though a later fixture held a reconstructable `added` patch. Fixed by `continue`ing past a non-`added` match instead of returning null, so the search only fails after exhausting every fixture. Added two tests: a modified-first/added-second pair now reconstructs the content (fails pre-fix), and a file that is only ever modified still raises not_found (no false success). Full suite green (331 passed), typecheck clean. PR #92.

**Why prioritized.** Third issue of the night run, from a parallel dogfood bug-hunt across the not-yet-saturated repos. Confirmed firsthand with a scratch vitest test that failed pre-fix before writing the real fix. The change is strictly safe — it only newly recovers the added-in-a-later-fixture case and leaves every single-fixture outcome unchanged — consistent with this file's earlier robustness fixes (#61, the JSON.parse guard).

**Open questions / blockers.** None — ready for review.

## 2026-07-06 — Issue #93: README HITL example crashed on stale enum value (~30 min)

**What got done.** The README's "Interactive approval" example — the one demonstrating the human-in-the-loop gate on the single destructive tool — passed `recommendation: "approve with comments"` (space-separated), but #63 had switched the `post_review_comment` input enum to the underscored `"approve_with_comments"`. The code and its tests were fixed then; the README example was not, so the documented snippet threw `input_validation` on copy-paste before ever reaching the approval gate. Reproduced firsthand (`buildDefaultRegistry()` + `invoke`): the space form errors, the underscore form runs. Corrected `README.md:154` and added `test/readme-recommendation-enum.test.ts`, which asserts every README `recommendation:` literal is a member of the tool's live enum (`postReviewCommentTool.inputSchema`) — it fails on the pre-fix README, closing the gap where nothing executes the README's TS blocks. `npm test` 333 passed, `tsc` clean.

**Why prioritized.** Third real bug of the NIGHT loop, surfaced by the wave-5 "run the documented example end-to-end" lens (the same lens behind mcp #86 and chunking #112). Static code hunts had all gone empty; running the shipped examples is what keeps yielding in the saturated state.

**Open questions / blockers.** None — ready for review.

**Next session:** two more findings from the same wave landed in mcp-server-cookbook (filesystem-sandbox-py drops `isError`; internal-tools-bridge README fresh-clone numbers stale) — being worked serially this run.

## 2026-07-08 — Issue #95: executor fallback fires on non-retryable validation errors
**Duration:** ~35 min · **Branch:** `session/2026-07-08-0328-issue-95`

- `runStepWithRetryAndFallback` routed **every** non-approval `ToolError` to the declared `fallbackTo` tool — including `input_validation`/`output_validation`, which the retry layer treats as non-retryable (`DEFAULT_RETRYABLE_KINDS = ["internal"]`) and short-circuits with zero retries. But `docs/architecture.md` says the fallback fires "on exhaustion" of the primary's retries — a non-retryable kind never exhausts, yet the fallback ran anyway. Two failures: for `output_validation` the primary's `run()` had **already committed its side effect** before output validation failed, so firing the fallback **double-executed** the action; and the primary's real error was **swallowed** (the observation reported the fallback's success as `outcome: ok`, the cause surviving only in the `fallback_used` trace).
- Fixed by gating the fallback on the primary error kind being retryable (its policy's `retryableErrorKinds ?? DEFAULT_RETRYABLE_KINDS`), mirroring the #69 approval-kind gate; non-retryable kinds now surface to the replan path. Preserves the existing fallback-on-`internal` behavior.
- Reproduced firsthand with 3 new executor tests (2 fail pre-fix): `output_validation` no longer double-executes and surfaces as the step outcome; `input_validation` doesn't fire the fallback; a retryable `internal` error STILL falls back. Full suite 333 → 336 (pg-store skipped — needs Postgres), `tsc --noEmit` clean.

**Why this work, this session:** static queue exhausted; this NIGHT run's six parallel fresh-lens dogfood hunts surfaced it (retry/fallback/HITL-correctness lens), one of two real hits. The #69 fix had gated only the two approval kinds from the fallback; the retry layer separately excludes validation kinds, and the fallback layer had no such gate — no test had ever exercised fallback with a validation error.

**Open questions / blockers:** none — ready for review.

**Next session:** the "retry/fallback kind-gating parity" lens (the two recovery layers must agree on which error kinds are recoverable) is swept on aop — the only repo with this two-layer construct. Don't re-sweep elsewhere.

## 2026-07-08 — Issue #97: MemoryStore nested-object aliasing lets callers mutate stored trace history
**Duration:** ~30 min · **Branch:** `session/2026-07-08-0348-issue-97`

- `MemoryStore.writeRun`/`getRun` did `events: [...events]` — a shallow copy of only the array. Every event object (and its nested `step`/`plan`/`observation`/`ToolError` payload) stayed shared by reference, so a caller holding a returned event, or the executor still holding the objects it passed to `writeRun`, could mutate the stored trace history. The class docstring claimed the opposite ("callers can't mutate the stored state by holding a reference"). It was also a MemoryStore↔PgStore parity break: PgStore serializes each payload to JSONB (`JSON.stringify`) so it's fully isolated; MemoryStore (what the store tests and demo server run against) was not.
- Fixed by deep-copying events via `JSON.parse(JSON.stringify(...))` on both boundaries — chosen over `structuredClone` specifically to match PgStore's JSONB round-trip semantics exactly (it honors `toJSON`, e.g. `ToolError.toJSON`), closing the parity break rather than introducing a new divergence. Events are JSON-serializable by construction.
- Reproduced firsthand: 2 of 3 new store tests fail on pre-fix code (read-side "TAMPERED", write-side "TAMPERED_VIA_INPUT"); the third is a cost-bearing-event round-trip losslessness guard. Full suite 333 → 336 (pg-store skipped — needs Postgres), `tsc` clean.

**Why this work, this session:** the NIGHT run's final wave (3 hunts on genuinely un-hunted surfaces) surfaced this — the other two (mcp github-gists auth/SSRF, mcp internal-tools-bridge injection) came back honestly empty. Second aop issue of the run, but a distinct surface (trace store vs the executor #95 fallback gate) — this is the two-backend-parity aliasing lens (serializing backend isolates for free, by-reference one breaks parity), same class as lco #131 cache-poisoning.

**Open questions / blockers:** none — ready for review.

**Next session:** the two-backend-parity aliasing lens is now swept on aop's trace store. Not reachable in the shipped UI read path today (it JSON-stringifies immediately), but the write-side + idempotent-replay path is, and the contract was documented-and-false — worth the fix.

## 2026-07-09 — Issue #99: MemoryStore pr/total_cost reference aliasing
**Duration:** ~30 min · **Branch:** `session/2026-07-09-1521-issue-99` · **PR:** #100

- `MemoryStore` deep-copied the `events` array (the #97 fix) but still stored the caller's `input.pr` by reference and returned run summaries via a shallow spread, so callers could corrupt committed trace state by mutating the nested `pr` or `total_cost` objects — contradicting the class docstring and breaking parity with `PgStore` (which rebuilds both from row columns on every read).
- Added `cloneSummaryRefs` and applied it at the `writeRun` ingress and `getRun`/`listRuns` egress seams. Three regression tests (read-side pr/total_cost, write-side input.pr, listRuns) fail on pre-fix code and pass after; full suite 342 pass / 5 skip, `tsc` clean.

**Why this work, this session:** the static + parallel-hunt queue was globally saturated (all 8 dogfood hunts this run returned EMPTY); this real bug surfaced from my own firsthand read of the trace store — the aop hunt agent had a false negative, having assumed #97's `cloneEvents` closed the whole parity seam.

**Open questions / blockers:** none — ready for review.

**Next session:** the two-backend-parity aliasing lens is now fully swept on aop's trace store (#97 events + #99 pr/total_cost). No mutable nested objects remain in `RunSummary`/`RunDetail`; don't re-sweep this seam.

## 2026-07-10 — Issue #101: CLI approval stdin-EOF deadlock (~25 min, night)

**What got done.** `readSingleLine` attached `input.once("end")`/`once("close")` on every read. Node fires `end`/`close` exactly once per stream, so after stdin EOF the first approval resolved via the one-shot `onEnd`, but the next `readSingleLine` re-attached listeners on an already-ended stream — neither ever re-fires and no `data` arrives, so the promise never settled and `requestApproval` hung, deadlocking the run on its next destructive-tool approval. This is the EOF cause of the same "2nd approval hangs forever" symptom #85 fixed for the residual-drop cause. Verified firsthand with a `PassThrough` repro (the second approval races to TIMEOUT).

Tracked an `ended` flag in the provider closure via a persistent `once("end")`/`once("close")` listener, compute `alreadyEnded` (flag OR `input.readableEnded`) at the start of each `requestApproval`, and short-circuit `readSingleLine` to the fail-closed empty-line resolution when the stream is already ended. Added a test locking "≥2 approvals after stdin EOF resolve deny, never hang" (PassThrough + Promise.race guard, like the #85 test); it hangs to the guard pre-fix. Full suite (343) + typecheck green.

**Why prioritized.** Static priority:high queue globally exhausted; surfaced by a second-wave sibling-incomplete-fix hunt agent and verified firsthand. The CLI-approval HITL-no-deadlock contract now covers both causes (residual-drop #85, EOF #101).

**Open questions / blockers.** None — PR ready for review.

## 2026-07-12 — Issue #103: read_file_at_ref abandons search on a patch:null added entry (~15 min, night)

**What got done.** `tryReconstructFromAnyFixture` (`src/tools/read-file-at-ref.ts:111`) returned `reconstructAddedFileFromPatch(file.patch)` directly, so an `added` file with `patch: null` — GitHub's shape for **binary/large added files** — yielded `null` and abandoned the fixture walk. A *later* fixture holding the same file with a real add patch was never consulted, so a recoverable file reported `not_found`. This is the null-patch sibling of **#91**, which changed `return null` → `continue` at line 110 for the status-mismatch case (the loop matches fixtures on `repo`/`pr.head` only, so the same file at the same head appears across fixtures with different base-relative statuses).

Captured the reconstruction and `return` only when non-null, else `continue`. Honors the search-all-fixtures contract for the null-patch case without fabricating success (still `not_found` when *every* matching added entry is `patch:null`). 2 tests in the #91 describe block. Full suite 345 pass, typecheck clean. `patch:null` on an added file is a valid, already-tested fixture shape (`fixtureFileSchema` has `patch: z.string().nullable()`; a test asserts `reconstructAddedFileFromPatch(null)` is null).

**Why prioritized.** Distinct seam from the already-fixed #97/#98/#99/#100 (store aliasing) and #101 (EOF) — the `read_file_at_ref` search-completeness vein (#91) with a still-bare null-patch branch. Found via a targeted sibling hunt, verified firsthand by code trace + a sibling-modeled test.

**Open questions / blockers.** None — PR ready for review.

## 2026-07-12 — Issue #105: architecture.md Trace snippet lists 7 event kinds but the union has 9
**Duration:** ~15 min · **Branch:** `session/2026-07-12-0957-issue-105`

- The illustrative `class Trace` snippet enumerated 7 event-log kinds while the real `TraceEvent` union has 9 (missing `retry_attempted`/`fallback_used` from the #5 recovery layer) — and it contradicted the same doc's line 116 ("nine variants"). Added the two missing kinds and a lock test that reads the `kind:` literals from `src/agent/trace.ts` and asserts the doc names every union kind and that its stated variant-count word matches the union size.

**Why this work, this session:** Ninth hit of the run — the doc-drift lens on an internally-inconsistent architecture snippet; tied to code with a regression test so it can't re-drift.

**Open questions / blockers:** none — ready for review.

**Next session:** Phase A merge PR for #105.

## 2026-07-14 (night) — Issue #107: eval-runner --pr accepts negative/non-finite/non-integer values that reach the GitHub API
**Duration:** ~20 min · **Branch:** `session/2026-07-14-0550-issue-107` · **PR:** #108

`eval-runner.ts` coerces `--pr` with a bare `Number()`, and the `--comment` guard only rejected a *falsy* value (`NaN` from `--pr abc`, or `0`). A truthy-but-invalid PR number — negative, non-finite, or non-integer (`--pr -5` / `Infinity` / `3.5`) — slipped through into `upsertStickyComment` and a GitHub API URL `.../issues/${pr}/comments`, turning an operator typo into a confusing API error. Fixed by extracting a side-effect-free `commentTargetError()` validator into `src/eval/runner.ts` (the bin runs `main()` on import, so it isn't unit-testable directly) that enforces the same finite-positive-integer contract the repo applies to `RetryPolicy.maxAttempts` (`retry.ts`) and `ExecutorOptions.maxReplans` (`executor.ts`, #29/#31). Verified firsthand in a node repl — and corrected the hunt agent's mis-analysis (it claimed `--pr NaN` reaches the API, but `NaN` is falsy and already caught; the real gap is negative/non-finite/non-integer only). Three unit tests; full suite (351) green, typecheck + build clean. Deferred the agent's second flag (trace-server `PORT` env coercion) — Node's `server.listen()` already throws a clear RangeError, so it fails cleanly; not churn-worthy.

**Why this work, this session:** Sixth hit of the night run — surfaced by the aop recent-fix sibling hunt (numeric-validation lens, sibling of #29/#31) and firsthand-verified/corrected before filing.

**Open questions / blockers:** none — PR #108 ready for review.

**Next session:** Phase A merge PR for #107.

## 2026-07-14 (night) — Issue #109: commentTargetError validates --pr but not --repo format
**Duration:** ~20 min · **Branch:** `session/2026-07-14-0722-issue-109` · **PR:** #110

`commentTargetError` (`src/eval/runner.ts`) validated `--pr` as a positive integer (#108) and checked `--repo` for presence, but never validated that `--repo` matches `owner/name`. A malformed but non-empty slug (`myrepo`, `has space/x`, `a/b/c`, `/x`, `org/`) is truthy, so it slipped past the `!repo` guard into the GitHub API URL `.../repos/${repo}/issues/${pr}/comments` and surfaced as a confusing 4xx instead of an up-front validation error — the exact "operator typo → confusing API error" failure mode the docstring already cites as the motivation for the `--pr` check. A sibling-incomplete-fix of #108 (the adjacent `--pr` param in the same function) and #29/#31.

Fixed by exporting the existing `REPO_FORMAT` regex from `validate.ts` — already used to enforce `owner/name` on the fixture-validation path — and applying it in `commentTargetError` (single source of truth, no duplicated contract). Verified firsthand via `tsx`: all five malformed slugs passed pre-fix and error post-fix; `org/repo` and `my-org/my.repo` still pass. Lock tests cover both directions; lint + typecheck clean, full suite (353 passed, pg-store skipped) green.

**Why this work, this session:** Third hit of the night run, surfaced by the aop sibling-incomplete-fix dogfood hunt and verified firsthand. This is the weaker sibling of #108 (impact is a clearer diagnostic, not corruption), but a genuine completeness gap with the enforcement regex already in-repo — filed priority:med.

**Open questions / blockers:** none — PR #110 ready for review.

**Next session:** Phase A merge PR for #109.

## 2026-07-16 (night) — eval-runner CLI exit-code plumbing (#111)

`src/bin/eval-runner.ts` returned the right 0/1/2 exit codes from `main()`, but the entrypoint was `main().catch(...)` with no `.then((code) => process.exit(code))`. On a resolved promise Node exits 0, so every non-zero signal was silently swallowed — including the `--comment` target validation that #108/#110 added (it returns 2, but the process still exited 0). A second coupled defect: a missing `--fixtures-dir` threw an unguarded ENOENT from `discoverCases`' `fs.readdir`, leaking a raw traceback at exit 1 where the sister `validate.ts` produces a clean exit-2.

Fixed by wiring `main().then((code) => process.exit(code))` (mirroring `validate.ts`) and wrapping the `discoverCases` call to translate ENOENT/read errors into a clean `::error::` line + `return 2`. Added a spawn-based CLI test file (the bin was never spawned in tests before) covering empty dir, missing dir, bad `--comment` target, and dry-run. Verified all four exit codes firsthand pre/post-fix. PR #112.

## 2026-07-17 — Issue #113: guard the eval-runner results write seam (exit 2)

#111 guarded the fixtures read seam (`discoverCases` → clean exit 2) and wired
`main()`'s return code to `process.exit`, but left the results write seam bare:
`atomicWriteFile` on the operator `--results-dir` throws (ENOTDIR when a path
component is a file, EACCES, ENOENT) through the top-level `.catch` as a raw exit-1
traceback. The write runs on every invocation (before the `--dry-run` return), so
it's readily reachable. Wrapped it to emit `::error::cannot write results` and
return 2, mirroring the read guard and the cross-repo write-seam contract
(lco#163, pyasync#85). Test spawns the bin with a results-dir whose parent is a
file. Shipped as PR #114.

## 2026-07-21 — eval-runner fixture/golden JSON.parse guard (#115, PR #116)

The eval-runner's 0/1/2 exit contract guards `discoverCases`' directory read (#111)
and the `--results-dir` write seam (#113), but the per-file content read +
`JSON.parse` *between* them was bare: a corrupt or vanished fixture/golden `.json`
threw a raw `SyntaxError`/`ENOENT` through the unguarded `evaluateAll` call to the
top-level `.catch` at exit 1. Doc-drift facet: `architecture.md` claimed the opt-in
`validate.ts` pre-flight "closes the JSON.parse gap in runner.ts", but the
`npm run eval` path never calls it. Added a typed `EvalInputError` + `_readJsonFile`
helper guarding both reads, caught at the CLI boundary → exit 2 (a genuine agent
error still exits 1), and corrected the doc. Two tests. Lesson: a read-guard on a
directory and a write-guard on output can sandwich an unguarded per-file content
read in the middle — check the middle process-read when the bookends are guarded;
and when a doc says "X closes a gap," verify X is actually on the hot path.

## 2026-08-04 — Issue #117: `slice` never throws, which is the whole problem

`TraceStore.listRuns({ limit, offset })` validated neither argument, and
`MemoryStore` implements pagination with `Array.prototype.slice`. `slice` never
throws. Give it a negative, a fraction, or `NaN` and it returns *something* — so
every bad window produced wrong data rather than an error.

Against three runs, newest first:

```
baseline      -> r3,r2,r1
{limit:-1}    -> r3,r2     silently drops the oldest run
{limit:2.5}   -> r3,r2     silently truncates
{limit:NaN}   -> (empty)   looks like "no runs exist"
{offset:-1}   -> r1        the OLDEST run, skipping the two newest
```

The offset row is the one that made me file this. It isn't an error and it isn't
a prefix — it's a *different page* than any valid offset returns, because
`slice(-1, …)` counts from the end. A caller paginating with a computed offset
that dips negative gets a plausible-looking page of the wrong rows. That is
precisely the "paginated reads can drop or duplicate a run across page
boundaries" corruption the `run_id` tie-breaker in the sort was added to prevent,
arrived at through the arguments rather than the sort.

Worth generalising: `Array.slice` used as a paginator is a silent-wrong-data site
whenever its arguments aren't validated. Unlike a database `LIMIT`, it has no
opinion about a negative.

`MemoryStore` is exported from `src/index.ts`, so this is public API. The UI is
*not* the exposed path — `clampNumber` in `src/ui/server.ts` already clamps, and
I added a test pinning that `?limit=-1&offset=-5` still returns 200 rather than
turning the new throw into a 500. And `listRuns` was the one public API in this
repo without the positive-integer contract that `AgentRun`'s `maxReplans`, the
eval runner's `--pr` and the tools' bounds all enforce.

`assertPaginationOpts` lives beside the `TraceStore` interface it enforces, both
backends call it, and it's exported so an external backend inherits it. It throws
rather than clamps: clamping belongs at an HTTP boundary, and a library caller
passing `-1` has a bug worth hearing about.

One thing I couldn't verify and said so in both the issue and the PR. `PgStore`
passes the same values into `LIMIT $1 OFFSET $2`, and Postgres rejects a negative
`LIMIT`, so the two backends disagreed — one errors, one returns wrong rows.
There's no Docker or `psql` on this machine and `PgStore`'s tests skip without
`DATABASE_URL`, so that half is reasoning from documented Postgres behaviour, not
a measurement. It doesn't change the fix, and the new `PgStore` test asserts the
guard fires *before* a pool is opened, so it holds with no database at all.

Same two test habits as the embedding-shootout work earlier today, and they keep
earning their place: one test reproduces the wrong rows rather than only
asserting the throw, and the lock counts `assertPaginationOpts` per `listRuns`
implementation instead of naming the two that exist.

381 passed. Shipped as PR #118.

## 2026-08-19 — the setTimeout clamp, transferred from a sibling repo (#122)

An hour earlier in this same run I shipped ai-app-integration-tests#97: Node
clamps any `setTimeout` delay above `2**31 - 1` to 1 ms, and that repo's retry
helper never bounded its backoff by it. I wrote the aop sibling down as a
follow-up — and then actually went and checked it, which is the part that
mattered. Grepping every TypeScript repo for `setTimeout` call sites, nextjs and
mcp pass fixed delays; aop computes an exponential.

Worth recording that this class is **JavaScript-only**. Python's
`asyncio.sleep` has no clamp — `asyncio.sleep(1e308)` simply waits — so the
eight Python repos cannot have it and shouldn't be swept.

The mechanism here is different from the aiapp version, which is why it's a
separate issue. This repo *has* a cap, `backoffMaxMs` — but it is optional with
no default, while the docstring says "clamped by `backoffMaxMs`" as though a cap
always applies. And a cap set *above* the limit is a cap that doesn't protect:
`2147483647` slept fully, `2147483648` slept 1 ms.

The best part was a falsified promise. The in-loop comment says the reported
`backoffMs` "is the actually-slept value so the trace event matches reality
(not the abstract formula)". Measured:

```
backoffMs=1000        -> reported 1000 ms,       wall 1003 ms   AGREES
backoffMs=3600000000  -> reported 3600000000 ms, wall    0 ms   DISAGREES
```

`onAttempt` becomes `retry_attempted` events, which `PgStore.writeRun` persists
and the trace UI renders. So the trace claimed a 41.7-day backoff for something
that took under a millisecond — in the repo whose entire point is a trustworthy
trace.

Why `#29`'s `validatePolicy` sweep couldn't see it: that sweep covered the
numeric domain — integer, finite, sign — and every offending value here is
finite and positive. Same reason aiapp's own `#24` sweep missed its version. A
numeric-domain sweep cannot see a platform representation limit.

The detail that mattered most in the fix: the schedule guard applies the cap
**exactly as the loop does** (`min(rawPeak, backoffMaxMs)`), not the raw
exponential alone. `{ maxAttempts: 26, backoffMs: 1000, multiplier: 2,
backoffMaxMs: 60_000 }` overflows raw but is genuinely bounded by the 60 s cap,
and rejecting it would break a working configuration. A guard has to model the
code it guards, not a simplification of it. There's a named test.

And there is no separate reporting fix. Once an over-limit sleep is
unconstructible, the reported number and the real sleep agree by construction —
so the false comment becomes true rather than being deleted, which is the
cleanest way to resolve a false prose assertion.

One gotcha: `ToolError`'s constructor is `(toolName, kind, message)` in that
order. My first probe passed the kind first, so `err instanceof ToolError` held
but the kind was wrong, nothing retried, and the recorded-sleeps array came back
empty — which I nearly read as the bug being absent. Read the constructor before
trusting an empty probe.

## 2026-08-19 — the eval score depended on the order findings were listed (#120)

`src/eval/score.ts` sorts candidate finding pairs with
`pairs.sort((p, q) => q.sim - p.sim)` — score-descending, no tiebreak. That
shape is recorded in portfolio memory as a class fixed twice already
(chunking-strategies-lab#68 for cosine ties, rag-production-kit#40 for RRF
ties), so the question wasn't whether it was a bug but whether I could make the
score actually move.

The method is the part worth keeping. My first two hand-built tie cases both
came out invariant, because the descending sort makes the greedy robust unless
the tie sits at the *top* of the list. Rather than reason harder, I wrote a
search over 3×3 distinct-message configurations from a small token vocabulary,
permuting both arrays, and it found cases immediately. When you believe a class
is present but can't construct it, search the space.

```
A = [a / b / a b]

G = [a b / a b c / a c d]   ->  2 matches   f1 0.6667   composite 0.8667
G = [a b / a c d / a b c]   ->  3 matches   f1 1.0000   composite 1.0000
```

The actuals are byte-identical; only the golden order differs. One ordering
reports a perfect score for the same review.

The key design point: the tiebreak is on **content** — `(severity, message)` of
both findings — not on `p.a - q.a`. An index tiebreak would make the result
independent of the sort's *stability* but not of the input order, which is the
actual defect. A tiebreak that references array positions cannot fix an
order-dependence bug. And it uses plain code-unit comparison rather than
`localeCompare`, because that call's locale-dependence is the open, JT-gated
question in #119 in this same repo.

Two things I was careful to state rather than let a reviewer discover. First,
this makes the greedy **deterministic**, not **optimal** — the measured case now
consistently reports `0.6667` rather than `1.0000`, because that is what greedy
yields under the deterministic order. Swapping greedy for Hungarian assignment
would be a D-011 revisit, not a bug fix. Second, the returned
`actual_index`/`golden_index` *must* follow the permutation, since a caller uses
them to look the finding back up; it is the score that must not move. Getting
that backwards would be a worse bug than the one being fixed, so it has its own
named test.

D-011 is completed rather than revisited: it fixes greedy 1:1 matching keyed by
severity at a 0.30 Jaccard threshold and says nothing about tie ordering. Only
equally-scoring pairs change relative order, and there's a test for each of
D-011's three properties plus one asserting that descending similarity still
dominates the tiebreak.

No committed-artifact drift: `docs/eval_snapshot.md` is locked to the live
renderer by `test/readme-snapshot.test.ts`, and that test still passes.

Small gotcha for next time: `FindingSeverity` is `blocker | concern | nit |
praise`, not high/medium/low. My first test helper defaulted to `"high"` and
`tsc` caught it.

## 2026-08-20 — the tie-break separator was a literal NUL byte (#120, Phase A repair)

PR #121 reached Phase A with every check green and `mergeable=MERGEABLE`,
`mergeStateStatus=CLEAN`. Its diff said `Binary files a/src/eval/score.ts and
b/src/eval/score.ts differ`. The tie-break key from #120 used U+0000 as its
separator, and it had been committed as a *literal* NUL rather than as the
`\u0000` escape. Git treats any blob with a NUL in its first 8000 bytes as
binary — so the one file whose ordering semantics were the entire point of the
PR had no reviewable diff, no blame, and no three-way merge.

Nothing in the toolchain could have caught it. The *string* is identical either
way, so `tsc`, `vitest` and every lint rule are structurally blind to the
difference; the only observable is the encoding of the source itself. The check
therefore has to read source bytes, which is what the new
`test/no-raw-control-bytes-in-source.test.ts` does — scoped to the byte classes
git's own binary heuristic reacts to, with tab, LF and CR excluded.

Before fixing it I pulled every changed file of all eleven PRs that run had left
open and scanned them for control bytes. Only `score.ts` hit. Worth noting that
mcp-server-cookbook#140 — a PR entirely *about* control-character trim parity —
came back clean, because that one built every character from a codepoint.

Two things fell out. First, the round-trip hazard runs in both directions: the
operator notes record literals being silently *lost* on the way in, making a real
divergence look like agreement; this is the other half, a literal that survived
and got committed. The new test file tripped on its own docstring, because the
escapes I typed into it arrived as raw bytes. Second, I corrected a prose claim I
had written in the #120 comment: it said the concatenation was injective because
U+0000 cannot appear in either half. `message` is free-form and JSON can carry a
U+0000 inside a string, so a collision is constructible. I left the separator
alone — a collision only makes those two pairs compare equal again, degrading to
the pre-fix tie for one pathological input — and rewrote the comment to state the
property the tie-break actually needs: determinism as a function of content.

**Why this work, this session:** it blocked the merge of #121 in Phase A.

**Open questions / blockers:** none.

**Next session:** #119 (MemoryStore `localeCompare` ordering) is still JT-gated.

---

## 2026-08-24 — Issue #124: an empty `GITHUB_TOKEN` blocked its own fallback

**How it was found.** Fourth repo this run in the sweep for
`process.env.X ?? "default"` — after nextjs#104, ai-app-integration-tests#101 and
mcp-server-cookbook#145. One grep, four separate issues.

But the sharper version of the lens isn't the grep. It is: **enumerate every env
read in the repo and compare their conventions.** This repo had four sites and
three conventions, and the majority was already right:

```
src/bin/trace-server.ts   Number(process.env.PORT) || 8766          correct
test/trace/pg-store.test  DATABASE_URL ? it : it.skip               correct
src/eval/comment.ts       process.env.GITHUB_TOKEN ?? GH_TOKEN      bug
src/trace/pg-store.ts     opts.x ?? process.env.DATABASE_URL ?? d   bug
```

And the tightest instance of "the same job done properly elsewhere" I have seen:
**one line apart, inside one function.**

```ts
if (opts.token) return opts.token;                            // truthy — correct
const env = process.env.GITHUB_TOKEN ?? process.env.GH_TOKEN; // nullish — wrong
```

**Two defects, and the second is worse.** Measured:

```
GITHUB_TOKEN='' + GH_TOKEN set     THROWS "GitHub token missing ... set GITHUB_TOKEN / GH_TOKEN"
GITHUB_TOKEN='  ' + GH_TOKEN set   -> "  "   sent as `Authorization: Bearer   `
```

The first is at least loud, but its message names — among the remedies — the
variable that *is* correctly set, so an operator reading it has no route to the
real cause. The second is silent: `"  "` is truthy, so it passes the existing
`!env` guard and goes out as a credential, turning a clear "token missing" into
a 401 from GitHub. Worth asking of every emptiness guard whether whitespace
passes it.

**Reachability.** `GITHUB_TOKEN` is *not* automatically present in a GitHub
Actions job — it must be mapped, and `env: GITHUB_TOKEN: ${{ secrets.X }}` with
an unset or misspelled secret expands to an **empty string, not to unset**. That
is the single most common way an environment variable ends up empty in CI.
Locally, `GH_TOKEN` is the `gh` CLI's own convention, so "GH_TOKEN correct,
GITHUB_TOKEN empty" is an ordinary state.

**One thing I could not measure, and said so.** `PgStore`'s chain has the same
shape, and an empty `DATABASE_URL` bypasses the documented
`postgresql://agent:agent@localhost:5433/agent_trace` default. What `pg` then
*connects to* I could not establish — `pool.options` doesn't expose the parsed
values and this repo's pg tests skip without `DATABASE_URL`. So I claimed only
what I could prove and made the fix independent of the unknown: the documented
default is what the operator expects, whatever `pg` would have done. Same
discipline as #119.

**An API-shape choice worth reusing.** `firstNonBlank` takes a list of *values*,
not of env names, so an explicit option can be threaded in ahead of the
environment. Precedence becomes argument order — which is what let
`opts.token` and `opts.connectionString` keep their precedence while being
judged by the same rule as everything after them.

**Test shape worth reusing.** The `resolveToken` tests capture the
`Authorization` header through the injected `fetchImpl` rather than calling the
private helper. The property under test is what reaches the wire, not what a
helper returns.

**Tests.** 24 new; 17 fail against a two-line narrowed revert. Suite 415 → 439
green (5 pg tests skip without `DATABASE_URL`), `tsc` clean.

## 2026-08-25 — `?limit=` returned one run instead of fifty (#126)

**What got done.** `/api/runs` resolved its `limit`/`offset` window through
`clampNumber`, which was not consistently lenient: it fell back for some
malformed values and clamped others to `lo`, and it could not tell an absent
parameter from a present-but-empty one. `?limit=` returned **one** run, because
the guard tested `raw === null` — which is *absent* — while a present-but-empty
value is `""` and `Number("") === 0`, which the clamp then lifted to `lo`. And
`?limit=0x10` yielded 16 while `?limit=1_000` yielded 50: two non-decimal
spellings, opposite verdicts, from inheriting `Number()`'s domain instead of
stating one. The rule is now uniform — absent, empty, malformed, or below the
minimum all yield the documented default; above the maximum still clamps.

**The lesson here is a process one.** I filed and planned a *strict* contract —
400 for a malformed parameter — implemented it, and it broke two pre-existing
tests. One carried a written rationale with an issue reference: "`listRuns` now
throws on a bad window (#117). The server must keep clamping *before* it calls,
so a hand-typed query stays a 200 with the defaults rather than surfacing the new
`RangeError` as a 500." That is a prior decision, even without a D-NNN, and
overturning it on my own is what the memory protocol exists to prevent. I posted
a correction on the issue *before* opening the PR, narrowed the fix to what
nobody had chosen, and filed the posture question as a decision-revisit (#127)
for JT.

**The narrowing turned out stronger than the override.** That existing test's own
comment says a bad window "stays a 200 **with the defaults**" — and the code did
not do that: `?limit=-1` returned 1, not 50. So the narrowed fix makes the prior
comment *true* rather than contradicting it. When a prior test blocks you, read
its comment for a claim the code does not honour.

**The check that made me confident:** every pre-existing test passes unchanged.
Not one assertion edited or relaxed. That is what distinguishes respecting a
prior decision from quietly working around it.

**Open questions.** #127 — whether a malformed query parameter should be a 400 at
all. My recommendation is in the issue, with the case against.

**Also probed and left alone.** `eval/runner.ts`'s three aggregate means fall back
to `0` when there are no cases — the bottom of a [0,1] score range — but the CLI
guards `cases.length === 0` at exit 2, so the branch is unreachable through the
binary. And `discoverCases` sorts on `localeCompare`, which is the same class as
the open, JT-gated #119.

**Tests.** 22 new (`test/ui/runs-query-params.test.ts`), driven through the real
HTTP handler rather than a copy of the private helper. Neutering only the
empty-string early return and the below-`lo` return turns 5 of 32 red while the
controls stay green. Suite 439 → 461 green, `tsc` clean, prettier clean.

## 2026-08-26 — an upsert that updated 8 of 11 columns (#129)

**What got done.** `PgStore.writeRun`'s statement listed 12 columns in the
INSERT and 8 in the `DO UPDATE SET`. `run_id` is correctly excluded as the
conflict key; `pr_owner`, `pr_repo` and `pr_number` were simply missing. So a
re-write under an existing `run_id` kept the old pull request while updating
everything else.

**The lens was two implementations of one interface — the fourth time tonight.**
And this repo states the property itself: `PgStore.listRuns`'s comment says "so
the two backends of this interface can't disagree". A repo that writes down a
parity claim has handed you the test oracle.

**The transferable finding: an upsert's `DO UPDATE SET` is a subset of its
INSERT column list until someone checks.** Count both lists and diff them; the
conflict key is the only column that should be absent. Any `ON CONFLICT ... DO
UPDATE` anywhere has this question, and it is a purely structural check — no
database needed.

**And the structural test is worth more than the fix.** It drives the real
`writeRun` through a fake pool, parses the emitted SQL, and asserts every non-key
INSERT column appears in the UPDATE list — so the *next* column added and
forgotten fails there. A three-column fix would have been a one-time repair. When
a bug is one list falling out of sync with another list, test the sync, not the
items. There is also a companion asserting `run_id` is *not* self-updated, so
nobody satisfies the completeness check by adding a no-op — a completeness
assertion needs a partner forbidding the degenerate way to pass it.

**The severity argument was not staleness, it was self-contradiction.** The same
transaction deletes and re-inserts `trace_events`, whose `run_started` event
carries the *new* `pr`. So the `runs` row and its own event log named different
pull requests, and `getRun` returned both in one object. When a partial update
sits beside a full replace in one transaction, look for a row that disagrees with
its own children.

**A gotcha that cost a cycle.** The SQL lives in a JS template literal, so a
backtick in my explanatory SQL comment terminated the string — esbuild reported
"Expected ')' but found 'getRun'". The comment now says so.

**An honesty split, stated in the issue, the PR and the test.** No Postgres in
this environment, so the column omission is proven hermetically and the
end-to-end behaviour is asserted by a `pg-integration` test that CI runs. I did
not claim to have measured the second half.

**Tests.** 9 new. Removing the three columns again turns 3 of 8 red with the
MemoryStore, parameter and event-log controls green. Suite 466 → 475 (469 passed,
6 pg-gated skips), tsc clean.

## 2026-08-28 - issue #131: the sweep wrote down its own scope, and the scope was wrong

Both open issues here are decision revisits, so this was a hunt. I started with the
two-backend parity grid that had paid earlier tonight in another repo, and found it
closed: the pagination contract is genuinely centralised, called by both stores, and
the ordering divergence is already filed as its own decision revisit. So I went to
the least-touched file instead.

The environment-variable helper opens by listing the repo's env-reading sites -
"this repo had four env-reading sites and three conventions" - and describes the bug
it fixed in two of them. Counting the real population took ten seconds and found six.
The two it missed both read the same variable, and both carry the exact guard the
fix was written to replace: a truthiness check that a string of spaces walks
straight through. The helper's own docstring says so, about a different variable.

One of the two lives in a directory the sweep never looked at. My own first grep
reproduced that blind spot - I searched the package directory, found one missed
site, then widened to the repository root and found the second.

The harm is not the blank string; that one the old guard does reject. It is a
correct path carrying incidental whitespace, the kind you get from a dotenv line or
a command substitution with a trailing newline. That is accepted, and then joined
into a filesystem path, where it becomes a *relative* path under a directory
literally named two spaces. The operator sees a file-not-found error several frames
away, naming a path with invisible characters at both ends.

So trimming is half the fix rather than a detail, and I gave it its own revert arm:
a version that rejects blanks but returns the untrimmed value fixes the rejection
and keeps the broken path, and three tests catch that.

Two things about the guard itself are worth remembering. It has two clauses covering
the same case, because the first is already true for an empty string - which reads
as thoroughness and is the opposite. And both copies are byte-identical, the same
hand-copied-rule shape that produced a divergence in another repo earlier tonight.

I also corrected both places the false enumeration lives, and then replaced the
enumeration with a discovery, because a comment cannot enforce a population and a
written list is exactly how these two sites survived a whole sweep. My first version
of that rule was stated negatively and immediately flagged two files that are
correct - they read the environment on purpose, to put an explicit option ahead of
it. Restating it as "a helper must be present" is a lesson already in my notes that
I still had to relearn by writing the wrong version first.

## 2026-08-31 — Issue #132: `PORT` resolution rejected falsy values, not invalid ones
**Duration:** ~1 session block · **Branch:** `session/2026-08-31-0805-issue-132`

- `Number(process.env.PORT) || 8766` implements "reject the values that are falsy, pass through the values that are truthy". `PORT=0` — the standard "let the OS pick a free port" — was unreachable; `PORT=abc` and `PORT=8080abc` silently became 8766; `-1` and `70000` passed straight through and threw several frames later inside `listen`. The invalid values that got rejected were the ones truthiness happens to catch.
- Replaced with `resolveIntEnv` / `resolvePort` in `src/io/env.ts`, using the integer grammar `mcp-server-cookbook` already settled across three servers, with one written-down divergence: unset **or blank** falls back here, because that is #124's contract for this repo. Recorded as D-014, scoped to boot-time env vars and explicitly not settling #127's request-time question.
- **The exemption that hid it had a completely true reason.** `env-read-population.test.ts` excused this site because `Number("  ")` is `0`, i.e. falsy, so it has no blank-but-truthy hazard. All true — and it excused the whole site from the rule while a different defect sat in the same expression. The same line was labelled `correct` in four documents.
- **The anti-vacuous check failed the first time, and that was the useful part.** Reverting the call site while leaving the `resolvePort` import in place turned nothing red: the population rule is a file-level text heuristic satisfied by the mention alone. So the call site now has its own lock, stated both positively and negatively, and the revert turns two tests red.
- 38 new tests, 487 → 525 green; typecheck and build clean.

**Why this work, this session:** it was the repo's only open issue that wasn't a decision-revisit, and the decision it asked for is cheap and reversible.

**Open questions / blockers:** none. #127 and #119 remain JT-gated and are untouched.

**Next session:** #127 if a decision is taken.

## 2026-09-01 — Issue #135: a rule that could not see what it was written to catch
**Branch:** `session/2026-09-01-0759-issue-135`

- The env-read population test asked whether a source file *mentions* one of the
  env helpers anywhere in its text. An `import` alone answers yes. Reverting the
  trace server's port resolution to a raw `process.env` read, with the import
  left in place, left the file at six of six passing — the exact regression it
  exists to catch.
- The rule it wanted to state, "the value reaches a helper", is right; text
  matching cannot see whether a value flows anywhere. It now parses: every
  `process.env` node must sit inside the argument subtree of a helper call, or
  be the initializer of a parameter typed `NodeJS.ProcessEnv`. The issue had
  priced parsing at "a parser dependency in a test"; TypeScript is already a
  devDependency, because it is the typechecker, so the exact rule was available
  at the price of the approximate one.
- The nicest consequence is that the exemption list disappears. `src/io/env.ts`
  was excused by name; it is now excused by what it does, so a second module
  adopting the same injection seam is covered and one that abandons it stops
  being covered, with nobody maintaining a list. That list previously held a
  second entry whose stated reason was true in every word and which still
  excused a site with a different defect in the same expression.

**Why this work, this session:** the repo's other open issues are decision
revisits. This one was filed off the last session's own verification step, and
a `priority:low` label on "the guard cannot catch the thing it guards" is a
scoping judgement rather than a severity one.

**Open questions / blockers:** none. Data flow across a variable binding is
deliberately not modelled — no site writes it, and the rule flags it loudly if
one ever does, which is the right failure.

**Next session:** #127 and #119 both need decisions from JT.

## 2026-09-02 — #137: the docstring named a family the code hadn't joined

`atomicWriteFile` built its temp filename from the full target basename:

```ts
const tmp = path.join(dir, `.${base}.${process.pid}.${token}.tmp`);
```

Those affixes come to base + 25 bytes in the worst case (a Linux pid can be
seven digits), so a destination basename near the 255-byte NAME_MAX pushed the
temp name over and the write failed `ENAMETOOLONG` — for a target a plain
`fs.writeFile` accepts. Measured on APFS, simulating the exact temp name: at a
236-byte basename the plain write is fine and the temp name is 260 bytes and
fails. The threshold is around 231.

**Reachability, said plainly rather than dressed up:** no current caller gets
there. `eval-runner` builds `eval-${stamp}.json`, `render-eval-snapshot` writes
`docs/eval_snapshot.md`, and `--results-dir` is operator input only as a
*directory* — which `path.basename` never sees. This closes a gap in the
primitive, not a live failure, and the test is what stops it reopening.

**What made it worth closing is the prose.** The file's own docstring positions
itself in a family: `rag_kit/io_utils.atomic_write_text` (rag#44/#45),
`eval_harness/io_utils.atomic_write_text` (leh#51, D-015),
`emb_shootout/io_utils.atomic_write_text` (ems#37), and the TypeScript pattern
leader `servers/filesystem-sandbox/src/atomic_write.ts` (mcp#37). Every one of
those four carries a cap; this one did not. The cap landed in mcp#96 and
rag#128 — *after* this port was copied — so it simply never received the
follow-up. A helper that names its family in a comment is making a parity
claim, and that claim is a diff worth running.

The pattern leader even records the reason the guard wasn't carried across:
"since `write_file` takes a **client-supplied path**, that spurious failure is
reachable". True there, false here. That is why nobody ported it — and it is
the general trap: when you port a helper, the *reason* for a guard travels
worse than the guard does. Ask whether you are copying the reason or the
property.

The tests are written as a **relation between two calls**, not as a fact about
the filesystem: for any basename the host's own plain `fs.writeFile` accepts,
`atomicWriteFile` must accept it too — and a host that refuses the plain write
skips that row rather than failing. Nothing asserts something only this machine
believes. Rows at 200/225/231/240/250 bytes, plus a 150×"é" name (300 bytes,
comfortably under budget in *characters*) that a byte-slice would split
mid-codepoint. And a maximality assertion, because a cap returning `""`
satisfies every length check there is.

Reverting the cap turns 4 of the 7 red and leaves the short-name rows green.
Suite 548 → 555, `tsc --noEmit` clean.

**Why this work, this session:** both of this repo's open issues (#127, #119)
are JT-gated decision-revisits. This came out of a portfolio-wide sweep of
`atomic_write` helpers that closed the same class in nine Python repos earlier
in the run; the two TypeScript ports are its cross-language members.

**Open questions / blockers:** none. Note for future sessions: this repo has no
`lint` script — the CI gates are `npm run typecheck` and `npm test`.

**Next session:** `ai-app-integration-tests`' `src/io.ts` has the identical
uncapped helper and the identical family prose.

## 2026-09-09 — Issue #139: three of the five TraceStore rules were copies
**Branch:** `session/2026-09-09-0747-issue-139`

`MemoryStore` and `PgStore` are two implementations of one interface. Two of the
five rules they both need were shared deliberately — `aggregateCost` and
`assertPaginationOpts`, the latter with a comment saying exactly why ("from the
same validator, so the two backends of this interface can't disagree"). The
other three were byte-equivalent copies, and nothing recorded why.

I diffed all three pairs before filing, with comments and whitespace normalized:
two identical, the third differing in spelling only. So this was filed as
hygiene with the diff attached rather than as a bug, and it removes no live
defect. What it removes is the shape that produced one — #129's own comment
calls a subset-updating upsert the two backends "disagreeing about what
`writeRun` means".

`deriveStatus` is the costliest of the three to get wrong, because its output is
*also* constrained at the database. A fourth status invented on the memory side
passes every hermetic test and fails only in the `DATABASE_URL`-gated job.

The test has two halves and the falsification is what shows neither subsumes the
other. Re-copying a *drifted* `deriveStatus` turns 3 red. Re-copying an
*identical* one — the shape the repo actually had — turns 2 red, and only the
structural arm. A behavioural parity test cannot catch a re-paste, because two
identical copies agree by construction. When the fix *is* the sharing, the
structural test is not a bonus; it is the test.

The structural rule discovers its population — a top-level function whose
parameter is an event log — rather than listing the three from the issue, and on
its first run it found a fourth: `aggregateCost`, already correct and already
shared. It is named in the anti-vacuous list rather than filtered out to match
what I had written down.

**Why this work, this session:** both of this repo's other open issues are
maintainer-gated decision-revisits, and it had gone six days untouched. This one
I filed earlier in the same run while hunting, then worked.

**Open questions / blockers:** none for this issue. Deliberately not smuggled in:
`recommendation` has no `CHECK` constraint while `status` does, and
`rowToSummary` casts both into their unions — one cast backed by the schema, one
not. That is a migration and needs its own issue.

**Next session:** the `recommendation` constraint question, if it survives a
look at whether the free-text column is deliberate.

---

## 2026-09-10 — the refactor shared three rules and an unguarded domain (#141)

**Focus:** the `ts` input domain of the derivations `#140` promoted to shared.

**What got done.** #140, merged at the top of this run, moved `deriveStatus`,
`deriveStartedAt` and `deriveFinalizedAt` from per-backend copies to one shared
definition, arguing that the two `TraceStore` backends must not "disagree about
what `writeRun` means". It achieved exactly that. What it shared was an
unguarded input domain.

`TraceEvent.ts` is a `number` produced by a public, pluggable `Clock`, and
nothing validated what a clock returns before `new Date(ts).toISOString()` saw
it. A non-finite `ts` threw `RangeError: Invalid time value` — naming no
function, no field and no value — out of *both* backends. That is the parity
#140 delivered, on a crash; parity on a crash is still parity and still a bug.

The fractional case is the silent one. `1234.5678` survives `MemoryStore`'s
round trip exactly while the derived summary reads `...01.234Z`, so the stored
event and the summary disagree about when the run started — and `init.sql`
declares `ts BIGINT NOT NULL`, which cannot hold it at all, a failure visible
only in the `DATABASE_URL`-gated job.

**The code pointed at the way in.** The default clock's comment called
`Date.now()` "monotonic ms-since-epoch". It is not monotonic. A developer who
takes that requirement seriously reaches for the function that *is* —
`performance.now()` — which returns a fractional value. The bug and the comment
that leads a caller to it were in the same file, and the comment is corrected
here.

**And the fix was two definitions up.** `assertPaginationOpts` is shared for the
identical stated reason (#117: "from the same validator, so the two backends of
this interface can't disagree"), validates its numeric inputs with exactly the
predicate these needed, and throws exactly the error type these threw *by
accident* — with a message, routed through `describe()`. Two numeric inputs in
one module should not report differently, so the new guard reuses that shape and
that helper rather than inventing a second style.

**My own guard was under-broad, and the boundary row caught it.**
`Number.isSafeInteger` alone admits `MAX_SAFE_INTEGER`, which is *outside*
`Date`'s ±8.64e15 range, so `toISOString()` still threw. A predicate name is not
a domain: the rule has to be the intersection of the constraints it must satisfy
— what `BIGINT` receives exactly, and what `Date` can represent — with a row at
each constraint's boundary. The second clause is spelled as the round trip
`Date` actually performs rather than as a magic constant, so it cannot drift.

**Every rejection asserts the message, not the error type.** `new Date(NaN)`
already threw a `RangeError`; the whole point is that it named nothing. A
type-only assertion would have passed against the unfixed code.

**Why this was prioritized.** Both open issues here are JT-gated
decision-revisits, so the surface was the PR merged this morning.

**Open questions / blockers:** none. Deferred: whether `Trace.emit` should
*also* validate. It is a second choke point on the same rule, and a rule applied
at two seams wants the shared-definition treatment rather than a copy — worth
its own look now that the derivation seam is guarded.

## 2026-09-11 — one predicate for two integer columns and a decimal one (#143, D-015)

**What got done.** `aggregateCost` guarded its three summands with a single
`Number.isFinite(x) && x >= 0`. The three destinations do not share a domain:
`total_input_tokens` and `total_output_tokens` are `BIGINT`, and `total_cost_dollars`
is `NUMERIC(12, 6)`. So a fractional token count was accepted, summed, round-tripped
by `MemoryStore` exactly, and unstorable by `PgStore` — visible only in the
`DATABASE_URL`-gated job. That is the sibling of #141, one function above the fix #142
landed this morning, and #142's own reasoning transfers word for word.

What made #143 findable was #142's own sentence: "Two numeric inputs in one module
should not report differently." That is a claim there are two. There were three, and
the third had the loosest domain while feeding the narrowest columns.

**The two halves deserve opposite treatment.** A fractional token count is corrupt
data — tokens are counted, not measured — so it is skipped, which is the partial-total
posture this aggregator documents. A sub-microcent dollar charge is real money:
skipping it loses it, and rounding each observation to the column's scale rounds it to
zero and loses the same money. So dollars are summed at full precision and the total is
quantised once — in the shared aggregator, not in either backend, because that is what
makes the two agree. `MemoryStore` used to keep the full-precision float while
`PgStore` handed the same float to a column that rounds silently, so `getRun` returned
a different number depending on which backend answered.

**My own test refuted my own argument, which is the best part.** I wrote "a single
sub-microcent charge is NOT skipped" and expected a value above zero. I got zero:
`NUMERIC(12, 6)` has no representation below 5e-7, and the value is zero in the column
whether or not the aggregator quantises. The claim I was entitled to is different and
narrower — the charge *enters the sum*, so ten thousand of them come to 0.001 instead
of 0. That is the real improvement, and the six-decimal floor is now a pinned, known
limitation rather than something I'd have asserted away.

**And the doc lock caught me naming the function I had just deleted.**
`docs/architecture.md` described the removal while still writing `isCountableCost` in
backticks, and the symbol lock correctly refused a backticked name that no longer
resolves. Reworded to name it in prose.

**Why this was prioritized.** Both of this repo's open issues are JT-gated
decision-revisits, so the work came from hunting, and the diff merged two hours earlier
in this same run was the richest surface — for the third time this session.

**Open questions / blockers:** none. Widening `total_cost_dollars`' scale would let the
report represent sub-5e-7 charges, but that is a schema change and deliberately not
decided here.

## 2026-09-22 — Issue #145: the fourth column
**Duration:** see the issue's plan/close comment timestamps · **Branch:** `session/2026-09-22-0811-issue-145`

This one came from reading my own prior note as an instruction rather than as a
summary. D-015's context line says "read the DDL beside every multi-field guard"
and "grep the module for `Number.is*` when a fix says two". I ran both literally
— one grep across `src/` for `Number.is*`, one across the SQL for
`BIGINT|NUMERIC|INTEGER` — and the fourth column fell out in two commands. A
memory note phrased as a method is worth more than one phrased as a conclusion.

`runs.pr_number` is `INTEGER`: 32-bit, ceiling 2,147,483,647, and the narrowest
numeric column in the schema. It sits in the same table as the two `BIGINT`s and
the `NUMERIC(12,6)` that D-015 did check. Every guard on it used
`Number.isInteger`, whose domain runs to `Number.MAX_SAFE_INTEGER` — about 4.2
million times the column's ceiling. Measured, `3000000000` is accepted by every
gate and round-tripped by `MemoryStore`, and would reach `PgStore`'s column as
`22003 numeric value out of range`.

Nothing generates a PR number that large, so this is not live — and the parity
framing is what makes it worth shipping anyway. The same input succeeds on one
backend and fails on the other, which is exactly the harm D-015 measured for
dollars and what #142 called "a failure visible only in the
`DATABASE_URL`-gated job". State reachability honestly and let the parity
argument carry the severity.

Three design choices, each with a neighbour built and run to show it mattered.
The bound sits at the **store seam**, called from both `writeRun`
implementations, because guarding only the CLI leaves every programmatic caller
unguarded — that neighbour goes five arms red. It **throws** rather than
skipping, deliberately the opposite of `aggregateCost` twenty lines away: a
total is made of many observations and can be partial, whereas `pr.number` is
which pull request the run is *about* and has no partial answer. And the scope
is **narrow** — `validate.ts`'s integer helper is shared by `pr.number`,
`additions`, `deletions`, `changed_files` and `changes`, and only `pr.number`
has a column behind it, so bounding the shared helper would be a storage
constraint on fields with no storage. That neighbour goes one arm red, and that
single arm is the entire defence against the tempting one-line fix.

I checked the deferred item rather than leaving it open: `trace_events.seq` is
`INTEGER` too, but it is the loop index in `PgStore.writeRun` — internally
generated, bounded by the events array, nothing to guard. Five minutes, and it
stops the next run re-hunting it.

Two things the tooling caught. My test fixture shape was a guess — I put the
three counts under a `diff` key and they live under `pr` — so the arm now loads
a committed fixture and perturbs three fields, which exercises the real schema
instead of my model of it. And the doc-symbol lock caught `isInteger`, the third
language global to land in `EXTERNAL_SYMBOLS` after `isSafeInteger` and
`isFinite`, and the third time a column-domain paragraph has needed one. They
arrive together because naming the predicate is *how* these paragraphs explain
the mismatch.

Suite 668 → 681, no pre-existing test modified, `tsc --noEmit` clean.

**Open questions:** none.

## 2026-09-24 — Issue #147: rendering cannot change the verdict
**Duration:** ~4 min · **Branch:** `session/2026-09-24-0818-issue-147` · **Decision:** D-017

- The sticky PR comment could contradict itself across its own first two lines. A composite of `0.8499` published `:warning: composite < 0.85` beside `composite **0.850**`; `0.6499` published `:x: composite < 0.65` beside `composite **0.650**`. Both boundaries were reachable.
- The defect existed only in the *relationship* between two correct things: the classification is right in every colliding case, and so is the number. Each is right on its own, so no assertion on either could ever fire.
- The three bands moved into one declared table that both the headline and the renderer read. Each boundary previously existed twice — once in a comparison, once spelled into the prose that comparison returns.
- `renderComposite`'s rule is one step up from the four sibling repos worked this same run: **rendering must not change the verdict**. There is no second number to differ from, so "widen until the two numbers differ" does not apply. Expressed over `bandFor`, so a fourth band is covered the moment it is declared.

**Why this work, this session:** hunted. It is the hardest spelling of the run's dominant class, and the AST population arm written for `llm-eval-harness#252` an hour earlier provably cannot see it — its own docstring says a one-string rule cannot reach a two-string pair, and this is exactly that.

**Open questions / blockers:** none. `docs/eval_snapshot.md` regenerates byte-identically.

**Next session:** two things. The grep that found this was a comparison operator against a *literal* (`composite_mean >= 0.85`), which is invisible to any pattern searching for the word "threshold" — worth adding to the sweep vocabulary. And rounding the comparison to match the display has now been built and rejected in four repos; it is worth naming as a standing anti-pattern.

---

### 2026-09-25 — #149: the rule was right, the scope was one line too narrow

This morning's Phase A merged #147, which stopped the eval comment's headline
and its composite value from disagreeing. Its architecture entry describes the
problem as the comment contradicting itself "across its own first two lines".
That sentence is true, and it is also the bug: the rule it established is about
*any* published composite, and the per-fixture table column — eleven lines below
in the same function — was still rounding to three places.

On a single-fixture run the mean and the fixture's own score are the same
number, so a run at `0.8499` printed a headline saying "composite < 0.85", then
an honest `0.8499`, then `0.850` in the table. Both boundaries, and the fixtures
directory is a command-line flag, so a one-fixture run is trivially available.

The detail worth keeping: the existing test module's own helper has been
building exactly that single-fixture run since #147. Every test in the file was
rendering the bad row, three lines below the line those tests were reading.
Nothing looked at the row. When a fixture already reproduces a defect, the gap
is in what the tests read, not in what they feed.

The rule is now enforced over the whole module rather than at a list of sites,
since naming sites is how the column survived the first time. The one
complication is that such a rule always has to exempt the helper it mandates —
done here by slicing that function out by position, so a second helper can't
hide behind the same exemption.

Two documentation locks fired on the way, and the second is good design: adding
a JavaScript builtin to the doc's allowlist also trips an arm pinning that
allowlist's exact contents, so widening it is a reviewed edit in two places
rather than a side effect of writing a paragraph.

## 2026-09-30 — Issue #151: .env.example for the four variables the code reads
**Duration:** ~1 min · **Branch:** session/2026-09-30-0904-issue-151

- Added `.env.example` (DATABASE_URL, GITHUB_TOKEN/GH_TOKEN, PORT, PORTFOLIO_ROOT, each with its reader and default) and a lock that derives every variable `src/` reads and requires it to be listed. Part of portfolio-ops#80.

**Why this work, this session:** handoff §10 requires the file and this repo never had one.

**Open questions / blockers:** none.

**Next session:** none.

## 2026-09-30 — Issue #153: the trace server's error says what failed
**Duration:** ~0 min · **Branch:** session/2026-09-30-0923-issue-153

- On a fresh clone, `npm run trace:server` (Postgres-backed, no database) answered every API call with `500 {"error": ""}`, because pg's refused connection is an `AggregateError` with an empty message. The body now names the refused connection, and the README says to use `-- --memory` for a Postgres-free look instead of pointing at `results/eval-*.json`, which the server never reads.

**Why this work, this session:** found by the fresh-clone Quickstart audit.

**Open questions / blockers:** #152 is open here too (MEMORY conflict only).

**Next session:** none.

## 2026-10-01 — Issue #155: three hand-typed URLs the "never 500" rule didn't reach
**Duration:** ~4 min · **Branch:** session/2026-10-01-0830-issue-155

- The trace server's #117 rule ("never 500 on a hand-typed URL") only covered the query parameters. Three cases slipped past it:
  - `/api/runs/%` was a 500 from `decodeURIComponent`. It now returns the route's 404.
  - A bad Host header was a 500 from `new URL`. The URL is now parsed against a fixed base.
  - `?offset=99999999999999999999` returned the first page, because a safe-integer check ran before the clamp. It now clamps to the cap.
- Malformed parameters still fall back to the default, leaving #127 untouched. 11 new tests; four revert probes all red.

**Why this work, this session:** found by this run's hunt, as sibling sites of #117's rule.

**Open questions / blockers:** none.

**Next session:** none queued.

## 2026-10-01 — Issue #157: atomicWriteFile keeps the umask and an existing file's mode
**Duration:** ~2 min · **Branch:** session/2026-10-01-0848-issue-157

- `atomicWriteFile` opened its temp file with an explicit `0o600`, and `fs.rename` carried that mode onto the target. Every eval-result JSON and `docs/eval_snapshot.md` came out owner-only regardless of umask, and an overwrite turned an existing 0644 file into 0600. The temp is now opened `0o666`, so the kernel applies the umask, and it is chmodded to an existing target's mode before the rename. `test/io/atomic-write-mode.test.ts` adds 6 tests: umask 022 and 077, overwrites of 0644/0600/0640, and a spawned eval-runner. Restoring the original file turns 4 of them red.

**Why this work, this session:** part of portfolio-ops#81, the portfolio-wide 0600 sweep.

**Open questions / blockers:** #156 is open here too (MEMORY conflict only).

**Next session:** none.

## 2026-10-02 — a request path starting with `//` is a path, not a host (#159)

#156 stopped a bad `Host` header from crashing the trace server's URL parsing.
The request path was the parser's other input. A path beginning with `//` was
read as a host name, so `//%` got a 500 and `//api/runs` was quietly routed as
`/runs`. The server now appends the path to a fixed origin, and anything that
still can't be parsed gets a 400. 7 new tests send raw requests, because Node's
own HTTP client cleans up the path before sending it.

## 2026-10-02 — eval-runner refuses malformed arguments (#161)

The eval runner read the word after a value flag without checking it. So
`--results-dir --comment ...` wrote results into a directory named `--comment`
and swallowed the request to post the PR comment, at exit 0. A trailing flag
crashed with a raw TypeError, and a misspelled flag was ignored. The sibling
`validate` command already refused unknown flags. Now a missing or flag-like
value, an unknown flag, or a non-integer `--pr` exits 2 before any work. While
probing, the reverted script wrote a stray `--comment/` directory into my local
checkout. I inspected it and removed it.

## 2026-10-02 — an exact 0.65 eval composite gets the 0.65 band (#163)

The same floating-point gate problem as llm-eval-harness#283, here in the
agent-eval PR comment. A review scoring exactly 0.65 came out as
0.6499999999999999, and the comment said ":x: composite < 0.65" above table
cells that add up to 0.65. Every input is an integer count and the weights are
tenths, so the score is now computed exactly as a fraction and rounded once.
The committed eval snapshot is unchanged byte for byte. 5 new tests.

## 2026-10-05 — the fixture capture command works as written (#165)

The instructions for capturing a new sample-PR fixture had a placeholder where
the PR's field list should be, and pointed to another document for it that
never had it. The raw GitHub object also fails the repo's own validator. And
the step that combined paged file lists kept only the first page. The command
is now complete and ends with the validator. Capturing the vector-search PR
with it reproduces the committed fixture's structure and all 35 files. The
document's claim that both PRs had merged before capture was also corrected.

## 2026-10-05 — the trace server says which port it's on (#167)

With `PORT=0` the trace server lets the operating system choose a port, but
its startup line printed port 0. It now prints the port it actually bound,
and a test starts the real server and loads the printed address.

## 2026-10-06 — the demo script records its own trace server (#169)

The demo script starts a trace viewer with two sample runs and then fetches
them. It only checked that something was listening on the port. If another
program already held that port, the script's own server failed to start
without saying so, and the demo fetched and recorded the other program's data
under a "hermetic fixtures" banner. The script now waits for its own server to
announce the port it bound, fetches from exactly that port, and fails with the
server's error when it cannot start. Setting the port to 0 now picks a free one.

## 2026-10-06 — the Postgres tests clean up after themselves (#171)

The Postgres integration tests run whenever `DATABASE_URL` is set, and the
docs tell developers to set it to use the Postgres trace store. Each test run
left seven test runs behind in that database, where they would show up in the
trace viewer. A second run against the same database failed: one test assumed
its rows were the newest, but it dated them to 2023, so anything already in the
database outranked them. CI never noticed because it starts from an empty
database every time. The tests now delete what they write and date their rows
from the current time. I checked this against a local Postgres seeded with
twelve real-looking runs.

## 2026-10-06 — eval --comment fails fast and cleanly (#173)

`npm run eval -- --comment` ran every fixture and wrote its results before
checking that a repo, PR and token were given. A missing token or a GitHub
error then crashed with a stack trace and the "bug" exit code, and a GitHub
server that never answered could hang the job. The target and token are now
checked first, GitHub failures exit 2 with a one-line error, and each GitHub
request gives up after 30 seconds.

## 2026-10-06 — a silent database no longer hangs the trace viewer (#175)

The Postgres trace store waited forever both to connect and for queries. A
database host that accepted connections but never replied left every trace
viewer request hanging. Connections now give up after 5 seconds and queries
after 10, and the viewer returns its normal error response, as it already did
when the connection was refused outright.

## 2026-10-06 — a failed trace write no longer leaves half a run behind (#177)

The Postgres trace store wrapped each run's writes in a transaction, but sent
every statement through the connection pool, which can hand each statement a
different connection. With two runs being written at once, a run that failed
partway was left half-saved: on a local Postgres, the rejected run kept its
run row and 9 of its 10 events. Each run's writes now go through one dedicated
connection, so a failure rolls back cleanly and a concurrent run is unaffected.

## 2026-10-06 — approval prompts keep early answers and let the CLI exit (#179)

The command-line approval prompt left standard input running after each
answer. An answer typed while the previous tool was still running was thrown
away, so the next prompt waited forever, and the program could not exit after
the run until input was closed. Input is now paused and released between
prompts and picked up again for the next one, and a test checks that a prompt
still waits for an answer that arrives late.

## 2026-10-07 — the decisions tool reads the portfolio's decision files correctly (#181)

The agent's tool for checking PRs against recorded decisions misread comments
and quotation marks in the decision files, so 73 of the 231 decisions across
the portfolio came back with a wrong field (for example a reversibility of
"unknown", or one garbled issue number). It now handles both, and all 231 parse
cleanly. Older files that write issue lists without quotes still work.
## 2026-10-07 — the eval handles a half-written golden file (#183)

A hand-labelled "golden" review file that was missing its review block, or had
an empty summary, crashed the eval runner with a JavaScript error. The code's
own documentation said such files are skipped with a warning. Now a golden with
no review block is skipped with a warning, as documented, and one with a
malformed review stops the run with a one-line error naming the file and field.
## 2026-10-07 — curly quotes no longer sink a correct finding (#186)

The eval's findings matcher split words only on plain ASCII punctuation, so a
model's curly quotes or em-dashes stuck to the words and a word-for-word
correct finding could score below the match threshold. It now also splits on
non-ASCII punctuation and normalises accents. The shipped eval's report is
unchanged. Also filed #185 for JT: anyone who pastes the sticky comment's
hidden marker into a PR comment can break the eval comment step.

## 2026-10-08 — a typo'd flag no longer makes `npm run validate` pass (#188)

The fixture validator printed its usage text for an unknown flag (for example
`--gloden`) or a second file name, and then exited 0, which means "clean". It
never validated the file, so a typo in a CI step turned a failing file into a
green check. Asking for `--help` exited 2, the error code. Now a usage mistake
exits 2 without reading the file, and `--help` exits 0. A comment in the
earlier eval-runner fix had claimed this validator "already refuses unknown
flags". It printed a refusal but did not exit with an error code.

## 2026-10-08 — a malformed fixture is a clean error, not a crash (#190)

The earlier fix (#183) made the eval check each hand-labelled golden file
before using it. The fixture file it is paired with was still read unchecked.
A fixture with no `repo`, no `files` or a `null` PR crashed `npm run eval`
with a JavaScript stack trace at exit 1, which is the code for a real bug.
`npm run validate` already reported every one of these files. The eval now
runs the same fixture check first. A malformed fixture now produces a one-line
error naming the file and the problem, and exits 2.

## 2026-10-08 — the file reader returns added files byte-for-byte (#192)

When the agent asked to read a file that a PR added, the tool rebuilt it from
the PR's diff but always dropped the file's last newline, and could not tell a
file that ends in a newline from one that does not. Checked against the real
repository, none of the 14 added files in the committed sample PR came back
exactly right. The rebuild now keeps the final newline unless the diff says the
file has none, and all 14 match their real contents.

## 2026-10-08 — both trace stores reject the same out-of-range timestamps (#194)

A run whose timestamps were outside the years 1 to 9999 was saved by the
in-memory trace store but rejected by the Postgres store with an unexplained
database error. The usual cause is a clock that counts microseconds instead of
milliseconds. The in-memory store also listed such runs in the wrong order. Both
stores now refuse these timestamps with the same clear error, which names the
value and points at a microsecond clock. Dates from year 1 through year 9999,
including the boundaries, were checked against a real Postgres and save
correctly.

## 2026-10-09 — The atomic writer follows a symlinked destination (#197)

Writing a results file or the eval snapshot doc through a symbolic link
replaced the link with a regular file and left the linked file unchanged. The
writer now updates the file the link points to, the same fix made in
ai-app-integration-tests today.

## 2026-10-12 — The fixture validator accepts only what `fetch_pr` can load (#199)

The validator is meant to catch a bad fixture before an eval run. It accepted
any text for `source` and for the PR's `state`, but `fetch_pr` only accepts
"github" and "open"/"closed". A fixture with `source: "github.com"` passed
validation, was silently skipped at run time, and the eval still printed a
normal score. Both fields are now checked. A new test changes every text field
of the sample fixtures and confirms that anything the validator accepts,
`fetch_pr` accepts too.

## 2026-10-12 — Cached files can't be served for the wrong ref or path (#201)

In replay mode, `read_file_at_ref` names cached files by turning slashes into
underscores. So the branch `feature/x` and the branch `feature_x`, or the files
`src/a.py` and `src_a.py`, ended up sharing one cache file, and the tool could
return the wrong branch's or wrong file's contents. Each part of the name is
now encoded so no two inputs can share a file. No cache ships with the repo
yet, so this only affected a cache someone had populated themselves.

## 2026-10-12 — A bad timestamp on any trace event is caught before writing (#203)

Each event in a run's trace has a timestamp that must be a whole number of
milliseconds, because the database column is an integer. Only the first and
last events were checked. A fractional or invalid timestamp on any event in
between made Postgres reject the write, and the whole run was lost with a raw
database error, while the in-memory store quietly kept it. Every event is now
checked up front, so both stores refuse the same runs with the same clear
message. This was verified against a real Postgres 17.

## 2026-10-13 — A run's total cost always fits the database column (#205)

The database stores a run's total cost with six decimals and a ceiling of one
million dollars. Each step's cost was checked against that ceiling, but the
total was not: two large step costs, or one just under a million that rounds up
to exactly a million, made Postgres reject the write and the whole run was lost,
while the in-memory store kept it. Now a step cost that would push the total
past what the column can hold is skipped, the same way other unusable costs
already are, and token totals likewise stay within what the database stores
exactly. Verified against a real Postgres 17.

## 2026-10-13 — CI-check recordings get a file per ref (#207)

The CI-check tool reads recorded check results from a file named after the
owner, repository and branch. Slashes in the name were turned into
underscores, so branches like `feature/x` and `feature_x` shared one file: only
one of them could be recorded, and asking for the other reported a corrupt
recording instead of "no recording". This is the same naming problem fixed in
the file-reading tool yesterday; the CI-check tool now uses the same
collision-free naming.

## 2026-10-13 — Two different run ids can no longer overwrite each other in Postgres (#209)

A run's id is stored in a text column. Two kinds of character cannot be stored
there as themselves: a NUL, and half of an emoji left over when a string is cut
in the middle. Postgres quietly replaced the half-emoji with a placeholder, so
two different ids became the same id and the second run overwrote the first;
the in-memory store kept both. A NUL in a hand-typed run URL made the trace
viewer return a server error. Both stores now refuse such an id with a clear
message, and looking one up returns "not found". Verified against a real
Postgres 17.

## 2026-10-13 — A zero retry delay no longer becomes "not a number" (#211)

A tool's retry policy can ask for no delay between attempts (`backoffMs: 0`).
The delay is computed as the base times the multiplier raised to the attempt
number. With a large multiplier, or more than about a thousand attempts, that
power becomes infinite, and zero times infinity is "not a number" in
JavaScript. The safety check added in #122 compares the delay to a maximum, and
that comparison is always false for "not a number", so the policy was
accepted. The retry then slept a 1 ms timer with a Node warning, and the trace
recorded the delay as `null`. A zero delay is now zero at every attempt, and the
check and the retry loop use one shared calculation.

## 2026-10-14 — An odd character in a branch name no longer crashes a review (#213)

The fix for #201 named cached files by percent-encoding each part of the name.
That encoding fails outright on a "lone surrogate", a broken half of an emoji
that JSON can still carry. The tools accepted such names, so when the planner
asked `read_file_at_ref` for one, the tool crashed with an unexpected error and
the whole agent run stopped without a review. `run_check` did the same once
#208 landed (mid-session), because it adopts the same naming. Both tools now reject
these names as invalid input, and the planner sees that as an ordinary failed
step it can plan around. No real branch or file name can contain one.

## 2026-10-14 — A search result next to an emoji no longer loses the run (#215)

`search_repo` shortens a long matching line to 240 characters. It counted in
JavaScript's internal units, where an emoji takes two, so when an emoji sat
exactly on the cut, the hint kept half of it. Postgres refuses that broken half
inside the JSON it stores, so the whole run was lost, while the in-memory store
kept it. The tool's own input was fine; the shortening created the problem.
The cut now steps back one unit instead of splitting a character. Verified
against a real Postgres 17.

## 2026-10-14 — The trace viewer refuses a mistyped flag instead of starting the wrong server (#217)

The trace viewer has one option, `--memory`, which starts it with two sample
runs and no database. It only checked whether that exact word was present and
ignored everything else, so a typo such as `--memroy` quietly started the
database-backed server instead; on a fresh clone every page then failed with a
database connection error that said nothing about the flag. `--help` did the
same and held a port open. The other two command-line tools already reject an
unknown flag and answer `--help`; the trace viewer now does too, before it
starts anything.

## 2026-10-15 — The missing-token hint now names the step a workflow is missing (#219)

When `eval --comment` ran with no GitHub token, its error said that giving the
job `permissions: pull-requests: write` "makes this automatic". It does not.
That setting only controls what the job's token is allowed to do. A `run:`
step only sees the token if the workflow maps it in with
`env: GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}`, which is what this repo's own
eval workflow does. An operator who followed the old hint got the same error
again. The hint now names the `env:` mapping and the permission together.

## 2026-10-15 — The trace viewer's run-detail screen renders again (#221)

Clicking any run in the trace viewer showed a blank page, for every run,
including the two sample runs the viewer ships with. One line of the detail
screen set its styling as a plain text attribute, which the React library the
page uses refuses outright; the error took the whole page down. The list of runs
never used that kind of attribute, so the viewer looked fine until you opened a
run. The styling now lives with the rest of the page's styles, and a test fails
if that kind of attribute comes back. Checked in a real Chrome against both
sample runs.

## 2026-10-15 — A mistyped run link no longer blanks the trace viewer (#223)

The viewer puts the open run in the page address (`#run=<id>`). A hand-typed
address with a stray `%` in it made the page fail while reading it, and the
whole viewer went blank, including the run list. The server had already been
fixed for the same input (#155) and treats it as a run that does not exist. The
page now does the same: it shows its normal "run not found" message with a
link back to the list. Checked in a real Chrome.

## 2026-10-15 — The trace viewer shows why a tool was retried or swapped (#225)

When a tool call fails, the agent can retry it or switch to a backup tool, and
it records each of those as an event in the run's history. The trace viewer
was built two days before those two events existed and never learned to show
them. It printed them as raw data cut off after 120 characters, and the cut
landed before the error message, so the reason for the retry or the switch
never appeared. Both events now get their own readable line with the tool
names, the attempt and wait time, and the error, and their own colour in the
timeline. A test now fails if a new event type is added without the viewer
showing it. Checked in a real Chrome.

## 2026-10-15 — The run-detail status line spaces its separators evenly (#227)

The line under each run's summary in the trace viewer reads "Status · Started
· Finalized · tokens · cost". Two of its four dots were stuck to the text after
them ("·1200/300 tokens ·$0.02") on every run. The page's templating library
drops line breaks and the spaces around them at the edge of each piece of text,
and those two dots happened to end a line just before a value. The line is now
laid out so nothing is dropped, and a test fails if a template uses that layout
again. Checked in a real Chrome.

## 2026-10-16 — Switching runs in the trace viewer shows the run you picked (#229)

The run-detail screen kept its state when the URL switched to a different run.
After a "Failed to load run" error, correcting the address loaded the right
run but still showed the error. When switching quickly, a slow response for
the previous run could arrive last and replace the run you had just picked.
Each run now gets a fresh screen, and late responses for a run no longer on
screen are ignored.

## 2026-10-16 — The trace viewer's default files load from a folder with a space in its path (#231)

When the trace server was started from code without naming its static folder,
it worked out the folder from its own module URL but kept the URL encoding,
so a space became `%20` and the page and script returned 404. The path is now
decoded properly, and a test checks that no source file uses the encoded form
again.

## 2026-10-19 — Cutting text short no longer leaves half an emoji (#233)

Two places shortened text at a fixed position counted in JavaScript string
units, and an emoji takes two of those units. When the cut fell between them,
half an emoji was left behind. In the trace viewer, an observation row's
shortened value then showed a replacement-character box just before the
"...". The safe-write helper's shortened temporary file name could carry the
same broken character, even though its comment said that could not happen.
Both now cut before the whole emoji, using the rule #215 applied to
`search_repo`.

## 2026-10-19 — Run ids "." and ".." are refused (#236)

A run could be saved under the id "." or "..". It then showed up in the trace
viewer's run list, but opening it always gave "HTTP 404". Browsers treat those
names as "this folder" and "the parent folder" and rewrite the address before
it is sent, so no address could reach the run. Both stores now refuse those two
ids when a run is saved. Ids that only contain dots, like "a.b", still work.
An empty id has the same problem, but an earlier change kept it legal on
purpose, so that question is left to JT in #235.

## 2026-10-19 — A run's details are read in one consistent snapshot (#238)

With the Postgres store, opening a run read its summary and its event list as
two separate queries. If the same run was being rewritten at that moment, the
two queries could see different saves, so the page showed one review's
summary over another review's events. On a local Postgres 17 stress test this
happened in 883 of 22453 reads. Both queries now run inside one read-only
transaction that sees a single snapshot, and the same test showed 0 torn reads.

## 2026-10-19 — A "no" on an approval is never retried (#240)

A tool's retry settings could list the approval errors as retryable. When
they did, a human who denied a destructive action was asked again, up to the
tool's retry limit (three prompts in the reproduction). The code that decides
fallbacks already said the retry layer never retries approval errors. The
retry helper now ignores those two error kinds whatever the settings say, so a
denial is asked once and goes straight back to the planner. Other kinds the
settings list still retry as before.

## 2026-10-20 — Piped CLI output is no longer cut at 64 KiB (#243)

`npm run validate` and `npm run eval` printed their report and then ended the
process immediately. On macOS and Windows, output sent into a pipe is written
in the background, so anything past the first 64 KiB was lost. A 400-finding
`validate --json` piped into another program arrived as 65536 bytes of
invalid JSON. Long human-mode finding lists and long `eval --dry-run` tables
were cut the same way. Both commands now set their exit code and let the
process finish on its own once the output has been written. Linux was never
affected, so CI can't see the failure; the new tests guard macOS and Windows.

## 2026-10-20 — Fixture names in the eval comment show exactly as written (#244)

The eval comment on a PR shows each fixture's name in code formatting. The
name went through HTML escaping first, and Markdown never undoes that inside
code formatting, so a fixture called `a&b` showed as `a&amp;b`. A backtick in
the name also broke the formatting. The name now shows exactly as written: it
is wrapped in a run of backticks longer than any run inside it, and the pipe
escaping from #89 still applies. Two doc fixes came in the same change. The
README now describes the baseline's real rule (it flags changed files under
`infra/` or with Terraform names, not a keyword count), which explains the rag
fixture's 0.093. The retry settings doc now says a `maxAttempts` below 1 is an
error, not quietly raised to 1.

## 2026-10-20 — A dropped Postgres connection no longer kills the trace server (#242)

After every request the Postgres store keeps its connection open and idle for
a few seconds. If Postgres restarted, failed over, or closed that connection
in that window, the connection pool raised an error that nothing was
listening for, and Node stopped the whole trace server. Every later request
was then refused. The pool now has a listener that logs the error and carries
on. The broken connection is already thrown away, and the next request opens
a fresh one. In the reproduction, the next request now gets a normal 200 and
the server stays up.

## 2026-10-21 — The review summary in the trace viewer keeps its paragraphs and wraps long links (#251)

The trace viewer shows each run's review summary in a card at the top of the
page. That card had no rule for line breaks, so a summary written as several
paragraphs or a bullet list was squashed into one long paragraph, and a long
link ran off the right edge of the card. The summary now keeps its line breaks,
like the timeline entries below it already did, and breaks a long link to fit
the card. In a 420-pixel-wide browser the old summary was 65 pixels wider than
its card. The new one fits exactly.

## 2026-10-21 — The approval prompt shows the comment being approved (#250)

Before the agent posts a review comment, the interactive checkpoint asks the
operator to approve it. The README and the use-case doc say the operator sees
the rendered comment. In fact the prompt printed the tool's raw input as JSON,
with the summary squashed into one escaped line and the findings as nested
objects. The prompt now prints the same Markdown the comment tool produces:
heading, summary paragraphs, findings list and recommendation. Other tools
still show their input as JSON. The use-case doc also said the checkpoint does
nothing in replay mode, but it does ask there. That is deliberate: live posting
isn't built yet, so replay is the only place the approval gate gets exercised.
The doc now says so and points replay runs that shouldn't prompt to the
auto-approve provider.

## 2026-10-21 — A connection dropped mid-request no longer kills the trace server (#248)

The fix in #242 covered connections sitting idle in the pool. It did not cover
a connection that a request was still using. Opening a run's detail page and
saving a run both hold one connection for a short transaction, and while they
do, the pool stops listening for that connection's errors. If Postgres
restarted, failed over, or closed the connection at that moment, the error had
no listener and Node stopped the whole trace server. Both paths now go through
one helper that listens for errors for as long as it holds the connection, and
then hands the broken connection back to be thrown away. In the reproduction,
the request that lost its connection now gets a 500, the server stays up, and
the next request gets a normal 200.

## 2026-10-21 — Replay fixtures are read only under their exact name (#249)

On a Mac or Windows filesystem, which ignores letter case, the replay fixture
for `readme.md` is the same file as the one for `README.md`, even though git
treats them as different files. With only `README.md` recorded, asking for
`readme.md` silently returned `README.md`'s content as if it were a cached
copy. Asking for checks on `release/v1` when only `release/V1` was recorded
threw an internal error instead of reporting a missing fixture. Both tools now
read a fixture only when the directory holds that exact name, so these cases
come back as missing. The other half of the issue, changing the file naming so
both spellings can be recorded side by side, is a decision left for JT.

## 2026-10-22 — The approval prompt no longer lets the review text control the terminal (#257)

Since #253 the approval prompt prints the rendered review comment, and that
text comes from the agent's reading of someone else's PR. Invisible terminal
control characters in it reached the operator's terminal as they were. A
carriage return followed by an "erase line" code could wipe out the line being
read, another code could hide text, and a right-to-left override could reorder
it. The operator could end up approving something different from what gets
posted. The prompt now shows each of these characters as visible text, such as
`\r`, `\x1b` or `‮`, rather than passing it through. That way the operator
can see that something odd is in the text. The same applies to the JSON
preview other tools use, which had escaped the common control characters but
not the rarer 8-bit ones or the direction overrides. The comment that would be
posted is unchanged.

## 2026-10-22 — Atomic writes follow a relative symlink the way the OS does (#258)

When the file being written is a symlink, the safe-write helper writes to the
file the link points at, as a plain write does. It worked out where a relative
link points from the path it was given, not from the folder the link really
sits in. If that path went through a symlinked folder, a `..` in the link
climbed out of the wrong folder. The real file was left with its old content,
and a new file appeared somewhere else. The helper now starts from the link's
real folder, so it writes the same file a plain write would. Links that point
at a file that does not exist yet, and link loops, behave as before.

## 2026-10-22 — The Postgres trace store opens one connection pool, however many first requests arrive together (#259)

The Postgres trace store sets up its connection pool the first time it is used.
If several requests arrived at once, before the first one had finished setting
it up, each request set up its own pool. Closing the store then shut only the
last one, and the rest kept their database connections open for about ten
seconds, which kept the program from exiting. Requests that arrive together
now share the one pool being set up, and closing the store shuts it, even if
the setup was still in progress.

## 2026-10-23 — Atomic writes put their temporary file in the real destination folder (#265)

The safe-write helper writes to a temporary file next to the destination, then
renames it into place. It worked out "next to" by reading the path as text, so
a `..` straight after a symlinked folder climbed out of the link's own folder.
The operating system, though, follows the link first. The temporary file ended
up in one folder while the rename went to another. If those folders were on
different disks the write failed outright with a "cross-device link" error. On
one disk, writing into a new folder through such a path failed with "no such
file or directory". The helper now asks the operating system for the real
destination folder and creates the temporary file there. Ordinary paths behave
as before.

## 2026-10-23 — A huge timeout is refused up front instead of quietly becoming 1 ms (#264)

Node cannot set a timer longer than about 24.8 days. If it is given a longer
one, it sets the timer to 1 ms instead and prints a warning. The Postgres trace
store's connection and query timeouts, and the timeout on the GitHub calls that
post the eval comment, all accepted values above that limit. So someone who
passed a very large number to mean "no real timeout" got the opposite: every
request failed at once. Both settings now refuse a value above the limit, with
an error that names the setting and the limit. The trace store refuses it when
it is created. The comment calls refuse it before contacting GitHub. The limit
itself and every smaller value work as before.

## 2026-10-23 — A destructive tool's side effect runs once when its output fails validation, whatever its retry policy says (#263)

A tool's output is checked only after the tool has run, so when a destructive
tool such as "post a comment" returns a badly shaped result, the post has
already gone out. If the tool's retry policy listed that kind of failure as
retryable, the agent asked for approval and posted again on every retry, then
once more through the tool's fallback. One planned step produced four approval
prompts and four posts. For destructive tools this failure is now never retried
and never sent to the fallback. The run reports the validation error and the
planner decides what to do next. Tools that are not destructive can still opt
in to retrying it.

## 2026-10-26 — The built trace server serves its UI (#269)

`npm run build` only ran the TypeScript compiler, and the compiler only writes
out the files it compiles. The trace viewer's page and script (`index.html` and
`app.js`) are not TypeScript, so they never reached `dist/`. A trace server
started from the build answered "not found" for its own UI, although its API
worked. The build now runs a small copy step after compiling. The step copies
every non-TypeScript file under `src/` into the build, so a new asset added
later is included without a code change. A new test runs the build's own steps
into a scratch folder, starts the built server and loads the UI from it.

## 2026-10-26 — Eval case order no longer depends on the machine's language setting (#270)

The eval runner sorted its cases with a comparison that follows the computer's
language setting. On a machine set to Danish, "aa" is sorted as the letter "å",
which comes after "zz". So the same fixtures could be listed in a different
order in the eval comment and the eval snapshot. The current fixture names sort
the same way everywhere, so nothing changed in practice yet, but a new fixture
name could have triggered it. Cases are now sorted by plain character code, the
same rule the scorer already uses. One other locale-dependent sort remains in the
in-memory trace store, and it is deliberately left alone because it is an open
decision (#119).

## 2026-10-26 — `.env.example` describes the database setting correctly (#271)

The example environment file said that leaving `DATABASE_URL` unset gives an
in-memory trace store. It does not. The trace store then connects to the local
Postgres started by docker-compose. Only the trace server's `--memory` flag
gives an in-memory store. The example URL was also wrong: it named port 5432
and database `agent_traces`, but docker-compose runs the database on port 5433
as `agent_trace`. The comment now says what really happens, and the example URL
is the docker-compose one, which is also the code's built-in default. A test
now checks the example URL against both the code default and the
docker-compose file.

## 2026-10-27 — The built eval runner finds the repo's fixtures (#275)

The eval runner found the repo root by going up two folders from where it sits.
That works when it runs from source. After a build it sits one folder deeper,
so it treated the build folder as the repo root. It could not find the
fixtures and stopped with an error, and if you pointed it at the fixtures it
saved its results inside the build folder. It now goes up until it finds the
folder with `package.json`, which is the repo root from either place. A new
test builds the project into a scratch folder, runs the built runner from a
different working folder, and checks that it uses the repo's fixtures and
results folders. The other entry points were checked: none of them had the
same problem.

## 2026-10-28 — The test suite no longer leaves eval results in the checkout (#277)

Each `npm test` left five eval result files in `results/`. Four test files
ran the eval command without telling it where to write, and two of them did
it through the demo-capture script. Those tests now write to temporary
folders, and the demo script accepts a `CAPTURE_RESULTS_DIR` setting for the
same purpose. Without it, the script behaves exactly as before. A check that
runs around the whole test suite now fails the run, and names the files, if
any test leaves a new file in `results/`. With the old test files it failed
and named all five. PR #278.

## 2026-10-28 — An empty --results-dir no longer dirties the checkout (#279)

Running the eval with an empty results directory (which happens when a CI
variable is unset) wrote the results file into the repository root instead of
being rejected. The argument check now treats an empty or spaces-only value
the same as a missing one, matching how the tool already treats empty
environment variables and query parameters. PR #283.

## 2026-10-28 — The trace viewer answers HEAD requests and reports wrong methods correctly (#280)

The trace-server returned "not found" for every HEAD request, so `curl -I` and
uptime checks saw the viewer as down. It now answers HEAD exactly as GET but
with no body, and a known address reached with an unsupported method (POST and
the like) returns "method not allowed" with an `Allow` header instead of "not
found". PR #284.

## 2026-10-29 — The eval runner answers --help (#282)

`eval-runner --help` used to be an error: exit 2 and no usage text, and a
mistyped flag never showed the real ones. `--help` and `-h` now print the usage
and exit 0 without running the eval, and every argument error prints the usage
after its message. That matches `validate` and `trace-server`. The MCP server
bin still ignores its arguments, which is left as a separate call. PR #285.

## 2026-10-29 — The summary-length score counts characters the same way the findings score does (#281)

The eval's summary-length score counted the summary's length in a way that
depended on how its accented letters happened to be encoded, and it counted
each emoji as two characters. The findings score in the same report already
treated the two encodings as identical text, so one score's two halves
disagreed: a word-for-word copy of the golden summary, stored in the other
encoding, lost a little of its summary score while its findings score was
perfect. The length is now counted on the normalized text, one per character
(code point), so that copy scores a perfect 1. The shipped fixtures' report
is unchanged. PR #286.

## 2026-10-29 — The eval runner no longer takes -h as a directory name (#288)

After `-h` became a flag, `eval-runner --results-dir -h` still treated `-h` as
the directory name: it ran the eval and wrote its results into a `-h` folder
inside the checkout, exiting 0. Flag values that start with a dash are now
refused with a usage error. A folder whose name really starts with a dash can
still be given as `./-name` or by full path. The `--comment` target errors
(missing or malformed `--repo`/`--pr`) now print the usage text like every
other argument error. PR #290.

## 2026-10-29 — The trace viewer shows why a load failed (#289)

When the trace viewer could not load a page it showed only the status, e.g.
"Failed to load runs: HTTP 500". That hid the reason the server had already
put in its reply since #153, such as a refused database connection on a fresh
clone. Both screens now read that reply and show it: "HTTP 500: connect
ECONNREFUSED 127.0.0.1:1", "HTTP 404: run not found". When the reply is not
the server's usual error shape, the viewer still shows just the status. The
reason is displayed as plain text, so markup in it cannot inject HTML.
PR #291.

## 2026-10-30 — The review-posting tool accepts reviews that have findings (#292)

The tool that posts a review comment only accepted a review with no findings.
It expected each finding to carry a file plus `line_start`/`line_end`, while
the reviews the pipeline produces (including both committed answer keys) use
an optional file and an optional `lineRange: [start, end]`. The tool now takes
findings in that shape. A finding with a location is shown as
`file:start-end`, and a finding about the PR as a whole is shown without one.
The old `line_start`/`line_end` keys are refused outright, not quietly
dropped. The README example and the use-case doc were updated to match.
Posting to GitHub for real is still not wired. PR #293.

## 2026-10-30 — The golden validator checks findings the way the poster does (#294)

`npm run validate -- --golden` only checked each golden finding's severity
and message. A golden whose finding had a numeric `file`, a `lineRange` that
was a string or ran backwards, an empty file or message, or the old
`line_start` key passed validation. It then failed when the review was
posted. The validator now checks each finding with the same rules the
review-posting tool uses, so a golden that passes validation can be posted.
The README also stopped calling the approval checkpoint a "no-op" in replay
mode. As the use-case doc has said since #250, nothing is posted in replay
mode, but the operator is still asked to approve. PR #296.

## 2026-10-30 — A filename can no longer break or forge a posted finding (#295)

The review comment marked each finding's location by putting the file name
between single backticks. A pull request's author picks its file names. A
backtick in a name ended that marker early, and a line break in a name started
a fake extra finding in the posted comment, such as a "PRAISE" the agent never
wrote. Locations now use the same backtick handling the eval comment has used
since #244, moved into one shared helper, so any file name shows exactly as
written. File names containing a line break are refused, and the golden-file
validator refuses them too. PR #297, built on #296.

## 2026-12-02 — The lockfile no longer pins packages with known advisories that an in-range update fixes (#298)

The committed `package-lock.json` pinned versions of several packages that
have published security advisories, even though fixed versions exist inside
the ranges `package.json` already allows. On a clean install `npm audit
--omit=dev` reported 10 vulnerabilities (2 critical) and the full `npm audit`
reported 19. This session committed the lockfile that `npm audit fix` writes
without `--force`. `package.json` did not change and no source changed. After
it, the runtime audit reports 1 (zod, high) and the full audit reports 6. The
six that remain all need a major version bump: zod 3 to 4 at runtime, and
vitest 1 to 4 for the dev-only ones (vitest, tinypool, vite, vite-node,
esbuild). Those are written up in #299 for JT to decide. The suite is
unchanged at 1264 passed and 14 skipped; the skipped tests are the Postgres
ones that need a database. PR #300.

## 2026-12-08 — The golden validator refuses an empty summary, as the poster does (#301)

`npm run validate -- --golden` reported `ok` for a golden review whose
summary was the empty string. The review-posting tool refuses such a review,
because it requires a summary of at least one character. The validator only
checked that the summary was a string. The three review-level rules (summary,
findings, recommendation) now live in one exported schema that the tool and
the validator both use, so the two cannot drift apart on those fields. An
empty summary is now reported once, at `golden_review.summary`, with exit
code 1. Problems the validator already reported keep their existing codes.
A summary of only spaces is still accepted, because the tool accepts it. The
suite went from 1264 to 1278 passed, with the same 14 Postgres tests skipped.
The change was written on 2026-12-07 by a session that was interrupted before
pushing; this session re-ran the reproduction, the revert check and the gates
before opening PR #302.

## 2026-12-18 — The documented capture command works for a PR with no description (#304)

`fixtures/sample-prs/SCHEMA.md` documents a short pipeline for turning a real
pull request into a fixture, and the pipeline ends by validating what it
wrote. For a pull request with no description GitHub returns `body: null`,
the pipeline copied that through, and the validator refused it because it
wants a string. So the documented block failed at its own last line. The
block now writes `body: (.body // "")`, which turns a missing description
into an empty string and leaves a real one alone. Run against a public pull
request with no description, the block failed with one finding before the
change and validates cleanly after it. New tests read the jq programs out of
SCHEMA.md and run them, so the document and the validator are checked against
each other rather than against a copy. Those tests need `jq`; they skip
where it is not installed, except in CI, where a missing `jq` is a failure.
SCHEMA.md also now says that GitHub can report three file statuses (`copied`,
`changed`, `unchanged`) that schema v1 does not accept. Whether to accept
them is left for JT. The suite went from 1278 to 1283 passed on Node 25, with
the same 14 Postgres tests skipped. On the local Node 20.9.0 the two
capture-demo test files hang because the demo script does not exit there;
that is unrelated to this change and they pass on Node 25. The edit was
drafted on 2026-12-16 by a session that was interrupted before committing;
this session re-ran the reproduction, the revert check and the gates before
opening PR #305.

## 2026-12-23 — The run list showed one page and called it the total (#306)

The trace viewer's list of runs asked the server for 50 runs once and printed
the number it got in the heading. With more than 50 runs stored, the heading
read "Runs (50)" as though that were all of them, and the older runs could
not be reached from the page, even though the server has always been able to
serve later pages. The list now asks for 51 rows at a time. The 51st is never
shown; its presence tells the page that older runs exist. When they do, the
heading reads "Runs (newest 50 shown; older runs not loaded)" and a "Load
older runs" button fetches the next 50 and adds them underneath. Once
everything is loaded the heading goes back to a plain count. With 50 runs or
fewer the page looks exactly as it did. Nothing changed on the server.

Rendered in a scratch jsdom setup against a real trace server holding 120
runs, the old page showed "Runs (50)" and stopped at the 71st run; the new
one reaches all 120 in two clicks. If a new run is recorded between two
clicks, the server's pages shift by one, so the page drops any row it already
has rather than showing it twice, and no older run is skipped. The new run
itself only appears after a reload, as before. If more than 50 runs arrive
between clicks, the overflow is added below older rows; that is tested and
written down rather than fixed. If loading an older page fails, the rows
already on screen stay and the error appears beside the button.

One server limit surfaced: the list endpoint will not go past offset 10,000
and silently serves the page at that offset again. The viewer now notices,
because the server reports the offset it used, and shows an error instead of
a button that does nothing. Runs beyond that point still cannot be listed;
changing the cap is left for JT. The suite went from 1283 to 1303 passed on
Node 25, with the same 14 Postgres tests skipped; on the local Node 20.9.0
it is 1296 passed with the two capture-demo files excluded, for the same
unrelated reason as last session. The render was checked in jsdom, not in a
real browser. PR #307.
