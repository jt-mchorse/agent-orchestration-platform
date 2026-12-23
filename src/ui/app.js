// React-via-ESM-CDN trace viewer (#6).
//
// Loaded as a bare <script type="module"> from index.html with an
// import map pointing react/react-dom/client/htm at esm.sh. No
// bundler, no npm-side react surface — same dep-discipline reasoning
// as the stdlib http.server on the backend.
//
// Two screens:
//   1. RunList — list of run summaries with cost columns; clicking one
//      pushes a `#run=<id>` hash and switches to detail.
//   2. RunDetail — review card on top, chronological timeline below.

import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import htm from "htm";

const html = htm.bind(React.createElement);

function fmtDollars(d) {
  if (typeof d !== "number" || !Number.isFinite(d)) return "—";
  if (d === 0) return "$0.00";
  if (d < 0.01) return "<$0.01";
  return "$" + d.toFixed(2);
}

function fmtTs(iso) {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString();
  } catch {
    return iso;
  }
}

function recoLabel(reco) {
  if (!reco) return "no recommendation";
  return reco.replace(/_/g, " ");
}

function eventBody(ev) {
  switch (ev.kind) {
    case "run_started":
      return `pr: ${ev.pr.owner}/${ev.pr.repo}#${ev.pr.number}`;
    case "plan_emitted":
      return `v${ev.version} · goal: ${ev.plan.goal} · ${ev.plan.steps.length} step(s)`;
    case "step_started":
      return `[${ev.index}] tool: ${ev.step.tool} · rationale: ${ev.step.rationale}`;
    case "observation": {
      const o = ev.observation;
      if (o.outcome.kind === "ok") return `ok: ${o.step.tool} → ${shortJson(o.outcome.value)}`;
      return `error: ${errorLine(o.outcome.error)}`;
    }
    // The recovery events #5 added (#225). They fell to `default`, whose
    // 120-char JSON cut spent its budget on `ts` and `kind` and ended inside
    // `error`, so the message these events exist to record never showed.
    case "retry_attempted":
      return `${ev.toolName} attempt ${ev.attempt} failed, retrying in ${ev.backoffMs}ms · error: ${errorLine(ev.error)}`;
    case "fallback_used":
      return `${ev.from} → ${ev.to} · error: ${errorLine(ev.error)}`;
    case "re_plan_triggered":
      return `${ev.reason.kind}: ${ev.reason.toolName}`;
    case "finalized":
      return `reco: ${recoLabel(ev.review.recommendation)} · ${ev.review.findings.length} finding(s)`;
    case "aborted":
      return `reason: ${ev.reason}`;
    default:
      return shortJson(ev);
  }
}

function errorLine(error) {
  return `${error.kind} — ${error.message}`;
}

function eventClass(ev) {
  if (ev.kind === "observation") {
    return "event observation " + (ev.observation.outcome.kind === "ok" ? "ok" : "err");
  }
  return "event " + ev.kind;
}

// The cut lands on a code-point boundary (#233): slicing at a fixed UTF-16
// offset can split a surrogate pair, and the lone high half renders as U+FFFD
// before the "...". Same rule as `sliceCodeUnits` in src/tools/search-repo.ts
// (#215), inlined because this file loads from a CDN and cannot import it.
function shortJson(v) {
  try {
    const s = JSON.stringify(v);
    if (s.length <= 120) return s;
    const last = s.charCodeAt(116);
    const next = s.charCodeAt(117);
    const splitsPair = last >= 0xd800 && last <= 0xdbff && next >= 0xdc00 && next <= 0xdfff;
    return s.slice(0, splitsPair ? 116 : 117) + "...";
  } catch {
    return String(v);
  }
}

// The run id a `#run=<id>` hash names, or null for any other hash.
//
// Decoded under a guard (#223). A hand-typed malformed escape (`#run=%`, `%ZZ`,
// a truncated UTF-8 sequence) made `decodeURIComponent` throw `URIError` during
// render, and with no error boundary that blanked the whole app. #155 fixed the
// same throw on the server and settled the answer: a malformed id names no run.
// So the raw capture is kept as the id; `RunDetail` encodes it, the server
// decodes it back, and the screen shows its ordinary "HTTP 404: run not found".
function runIdFromHash(hash) {
  const m = hash.match(/^#run=([^&]+)/);
  if (!m) return null;
  try {
    return decodeURIComponent(m[1]);
  } catch {
    return m[1];
  }
}

// The error a non-OK API response rejects with (#289). Both screens rejected
// with just "HTTP " + status and never read the body, so the cause #153 made
// the server name (`{"error": "connect ECONNREFUSED 127.0.0.1:1"}`) never
// reached the page: a fresh clone with no database read only "HTTP 500". The
// server's error bodies are `{error, detail?}`; a body that is not JSON, or has
// no string `error`, keeps the bare status. The message is rendered as a text
// child, so a body carrying markup shows as text.
async function responseError(r) {
  let body = null;
  try {
    body = await r.json();
  } catch {
    // Not JSON (a proxy's HTML error page, an empty body): status only.
  }
  let msg = "HTTP " + r.status;
  if (body && typeof body.error === "string" && body.error) {
    msg += ": " + body.error;
    if (typeof body.detail === "string" && body.detail) msg += ": " + body.detail;
  }
  throw new Error(msg);
}

function useHashRoute() {
  const [hash, setHash] = useState(() => window.location.hash);
  useEffect(() => {
    const onChange = () => setHash(window.location.hash);
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  return runIdFromHash(hash);
}

// The run list pages (#306). It fetched `/api/runs?limit=50` once and headed the
// table "Runs (${runs.length})", so a store holding more than 50 runs read
// "Runs (50)" as if that were the total and the older runs could not be reached.
// The response is `{runs, limit, offset}` with no total, so each request asks
// for one row more than a page: a 51st row means older runs exist. That row is
// not shown; the next page starts at it.
const RUNS_PAGE_SIZE = 50;

// The list before its first page has loaded.
const NO_RUNS = { runs: [], nextOffset: 0, hasMore: false };

function runsPageUrl(offset) {
  return "/api/runs?limit=" + (RUNS_PAGE_SIZE + 1) + "&offset=" + offset;
}

// *list* with the `/api/runs` response *data* for the page at `list.nextOffset`
// appended.
//
// Rows whose `run_id` is already shown are dropped. The server orders newest
// first, so a run written between two page fetches pushes every older run one
// offset down and the next page begins with a row the previous page ended on.
// `nextOffset` advances by the rows the server returned for the page, not by
// the rows appended, so the dropped duplicate is not fetched again.
//
// The server caps `offset` (at 10,000) and echoes the offset it used. A request
// past the cap gets the page AT the cap again: every row a duplicate and a 51st
// row present, so the button would add nothing on every click. That is an
// error to show, not a page to append.
function appendRunsPage(list, data) {
  if (data.offset !== list.nextOffset) {
    throw new Error(
      `the server answered offset ${data.offset} for offset ${list.nextOffset}; older runs cannot be listed`,
    );
  }
  const page = data.runs.slice(0, RUNS_PAGE_SIZE);
  const shown = new Set(list.runs.map((r) => r.run_id));
  return {
    runs: list.runs.concat(page.filter((r) => !shown.has(r.run_id))),
    nextOffset: list.nextOffset + page.length,
    hasMore: data.runs.length > RUNS_PAGE_SIZE,
  };
}

// A bare count is a total, so it is printed only when every run is loaded.
function runsHeading(list) {
  if (list.hasMore) return `Runs (newest ${list.runs.length} shown; older runs not loaded)`;
  return `Runs (${list.runs.length})`;
}

function RunList({ onPick }) {
  const [list, setList] = useState(null);
  const [err, setErr] = useState(null);
  const [olderErr, setOlderErr] = useState(null);
  const [loading, setLoading] = useState(false);
  // A failed first page has nothing to show, so it takes the screen (`err`). A
  // failed older page keeps the rows already loaded and reports beside the
  // button (`olderErr`), which stays enabled for another try.
  const loadPage = (from) => {
    setLoading(true);
    setOlderErr(null);
    fetch(runsPageUrl(from.nextOffset))
      .then((r) => (r.ok ? r.json() : responseError(r)))
      .then((data) => setList(appendRunsPage(from, data)))
      .catch((e) => (from === NO_RUNS ? setErr : setOlderErr)(e.message))
      .finally(() => setLoading(false));
  };
  useEffect(() => {
    loadPage(NO_RUNS);
  }, []);
  if (err) return html`<div class="empty">Failed to load runs: ${err}</div>`;
  if (!list) return html`<div class="empty">Loading…</div>`;
  const runs = list.runs;
  if (runs.length === 0) return html`<div class="empty">No runs persisted yet.</div>`;
  return html`
    <h2>${runsHeading(list)}</h2>
    <table class="runs-table">
      <thead>
        <tr>
          <th>PR</th>
          <th>Status</th>
          <th>Recommendation</th>
          <th>Started</th>
          <th class="cost">In/Out tokens</th>
          <th class="cost">Cost</th>
        </tr>
      </thead>
      <tbody>
        ${runs.map(
          (r) => html`
            <tr key=${r.run_id} onClick=${() => onPick(r.run_id)}>
              <td>${r.pr.owner}/${r.pr.repo}#${r.pr.number}</td>
              <td><span class=${"status-" + r.status}>${r.status}</span></td>
              <td>${recoLabel(r.recommendation)}</td>
              <td>${fmtTs(r.started_at)}</td>
              <td class="tokens">${r.total_cost.input_tokens} / ${r.total_cost.output_tokens}</td>
              <td class="cost">${fmtDollars(r.total_cost.dollars)}</td>
            </tr>
          `,
        )}
      </tbody>
    </table>
    ${list.hasMore
      ? html`
          <div class="older-runs">
            <button disabled=${loading} onClick=${() => loadPage(list)}>
              ${loading ? "Loading…" : "Load older runs"}
            </button>
            ${olderErr ? html`<span class="older-err">Failed to load older runs: ${olderErr}</span>` : null}
          </div>
        `
      : null}
  `;
}

function RunDetail({ runId, onBack }) {
  const [run, setRun] = useState(null);
  const [err, setErr] = useState(null);
  // A response for a run this screen no longer shows is dropped (#229). The
  // effect re-ran on a hash change but nothing reset `err`, and the previous
  // run's fetch could resolve last: after `#run=missing` -> `#run=good` the
  // page still read "Failed to load run: HTTP 404", and a slow response for
  // the old run replaced the new one while the URL named the new one. `App`
  // also keys this component by `runId`, so each run starts from empty state.
  useEffect(() => {
    let current = true;
    fetch("/api/runs/" + encodeURIComponent(runId))
      .then((r) => (r.ok ? r.json() : responseError(r)))
      .then((body) => {
        if (current) setRun(body);
      })
      .catch((e) => {
        if (current) setErr(e.message);
      });
    return () => {
      current = false;
    };
  }, [runId]);
  if (err) return html`<div class="empty">Failed to load run: ${err}</div>`;
  if (!run) return html`<div class="empty">Loading…</div>`;
  // Styling goes in index.html's classes, never an inline `style="..."` (#221).
  // htm passes that attribute through as a string, React accepts only an object
  // for `style` and throws #62, and with no error boundary the throw unmounted
  // the app: this screen was blank for every run that loaded.
  // Never end a text line just before a line that starts with `${...}` (#227).
  // htm trims newline-bearing whitespace at both ends of every text chunk, so
  // "· \n ${x}" renders as "·x": the status line read "·1200/300 tokens ·$0.02".
  return html`
    <div class="nav"><a onClick=${onBack}>← runs</a> · <span class="crumb">${run.run_id}</span></div>
    <h2>${run.pr.owner}/${run.pr.repo}#${run.pr.number}</h2>
    <div class="review">
      <div class="summary">${run.summary || "(no summary)"}</div>
      ${run.recommendation
        ? html`<div class=${"reco reco-" + run.recommendation}>${recoLabel(run.recommendation)}</div>`
        : null}
      <div class="meta">
        Status: <span class=${"status-" + run.status}>${run.status}</span> ·
        Started ${fmtTs(run.started_at)} ·
        Finalized ${fmtTs(run.finalized_at)} · ${run.total_cost.input_tokens}/${run.total_cost.output_tokens} tokens · ${fmtDollars(run.total_cost.dollars)}
      </div>
    </div>
    <h2>Timeline (${run.events.length})</h2>
    <div class="timeline">
      ${run.events.map(
        (ev, i) => html`
          <div key=${i} class=${eventClass(ev)}>
            <div class="head">
              <span class="kind">${ev.kind}</span>
              <span class="ts">${ev.ts}</span>
            </div>
            <div class="body"><code>${eventBody(ev)}</code></div>
          </div>
        `,
      )}
    </div>
  `;
}

function App() {
  const runId = useHashRoute();
  const onPick = (id) => {
    window.location.hash = "run=" + encodeURIComponent(id);
  };
  const onBack = () => {
    window.location.hash = "";
  };
  return runId
    ? html`<${RunDetail} key=${runId} runId=${runId} onBack=${onBack} />`
    : html`<${RunList} onPick=${onPick} />`;
}

createRoot(document.getElementById("root")).render(html`<${App} />`);
