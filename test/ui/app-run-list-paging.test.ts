import { readFileSync } from "node:fs";
import path from "node:path";
import type { Server } from "node:http";
import { afterEach, describe, expect, it } from "vitest";
import { MemoryStore } from "../../src/trace/store.js";
import type { RunSummary } from "../../src/trace/store.js";
import { createTraceServer } from "../../src/ui/server.js";

/**
 * The run list pages, and its heading does not call a page a total (#306).
 *
 * `RunList` fetched `/api/runs?limit=50` once and headed the table
 * "Runs (${runs.length})". With 60 runs in the store the heading read
 * "Runs (50)" and the ten oldest runs could not be reached from the UI, while
 * the server had paged (`?limit=&offset=`) all along.
 *
 * `app.js` imports React from a CDN and renders at import time, so as in the
 * other UI tests it is not imported. The paging code is lifted from the shipped
 * source verbatim: the two constants, every top-level function, and
 * `RunList`'s `loadPage` closure, which is run with the component's four state
 * setters replaced by plain assignments and `fetch` pointed at a real
 * `createTraceServer` over a `MemoryStore`.
 */
const APP_JS = readFileSync(path.resolve(__dirname, "../../src/ui/app.js"), "utf8");

function functionBody(name: string): string {
  const m = APP_JS.match(new RegExp(`^function ${name}\\([^)]*\\) \\{\\n[\\s\\S]*?\\n\\}\\n`, "m"));
  if (!m) throw new Error(`${name} not found in src/ui/app.js`);
  return m[0];
}

/** `src` without whole-line `//` comments, which may quote the old shape. */
function code(src: string): string {
  return src
    .split("\n")
    .filter((line) => !/^\s*\/\//.test(line))
    .join("\n");
}

interface RunListState {
  runs: RunSummary[];
  nextOffset: number;
  hasMore: boolean;
}

interface Lifted {
  loadPage: (from: RunListState) => void;
  NO_RUNS: RunListState;
  RUNS_PAGE_SIZE: number;
  runsHeading: (list: RunListState) => string;
  runsPageUrl: (offset: number) => string;
}

/** The viewer's run-list state, driven by the shipped `loadPage`. */
class Viewer {
  list: RunListState | null = null;
  err: string | null = null;
  olderErr: string | null = null;
  loading = false;
  /** Every URL the lifted code fetched, in order. */
  readonly requests: string[] = [];
  private readonly lifted: Lifted;
  private settled: (() => void) | null = null;

  constructor(base: string) {
    const consts = [...APP_JS.matchAll(/^const (?:RUNS_PAGE_SIZE|NO_RUNS) = .*;$/gm)].map(
      (m) => m[0],
    );
    if (consts.length !== 2) throw new Error("RUNS_PAGE_SIZE / NO_RUNS not found in app.js");
    const functions = [...APP_JS.matchAll(/^(?:async )?function \w+\([^)]*\) \{\n[\s\S]*?\n\}\n/gm)]
      .map((m) => m[0])
      .join("\n");
    const loadPage = functionBody("RunList").match(
      /^ {2}const loadPage = \(from\) => \{\n[\s\S]*?\n {2}\};\n/m,
    )?.[0];
    if (!loadPage) throw new Error("RunList's loadPage not found in app.js");
    const fetchFn = (url: string): Promise<Response> => {
      this.requests.push(url);
      return fetch(base + url);
    };
    this.lifted = new Function(
      "fetch",
      "setList",
      "setErr",
      "setOlderErr",
      "setLoading",
      `${consts.join("\n")}\n${functions}\n${loadPage}\n` +
        "return { loadPage, NO_RUNS, RUNS_PAGE_SIZE, runsHeading, runsPageUrl };",
    )(
      fetchFn,
      (v: RunListState) => (this.list = v),
      (v: string | null) => (this.err = v),
      (v: string | null) => (this.olderErr = v),
      (v: boolean) => {
        this.loading = v;
        if (!v) this.settled?.();
      },
    ) as Lifted;
  }

  get pageSize(): number {
    return this.lifted.RUNS_PAGE_SIZE;
  }

  get heading(): string {
    return this.lifted.runsHeading(this.list as RunListState);
  }

  get ids(): string[] {
    return (this.list as RunListState).runs.map((r) => r.run_id);
  }

  private async load(from: RunListState): Promise<void> {
    const done = new Promise<void>((resolve) => (this.settled = resolve));
    this.lifted.loadPage(from);
    expect(this.loading, "loading is set while the page is in flight").toBe(true);
    await done;
  }

  /** What the mount effect does. */
  loadFirst(): Promise<void> {
    return this.load(this.lifted.NO_RUNS);
  }

  /** What the "Load older runs" button does. */
  loadOlder(): Promise<void> {
    return this.load(this.list as RunListState);
  }

  /** Load from an arbitrary state, for a position too far down to click to. */
  loadFrom(from: RunListState): Promise<void> {
    return this.load(from);
  }
}

const pr = { owner: "o", repo: "r", number: 1 };
const review = { summary: "s", findings: [], recommendation: "approve" as const };

/** Run *i* started one second after run *i - 1*, so a higher *i* lists first. */
async function writeRun(store: MemoryStore, i: number, prefix = "run"): Promise<void> {
  const ts = 1_700_000_000_000 + i * 1000;
  await store.writeRun({
    run_id: `${prefix}-${String(i).padStart(5, "0")}`,
    pr,
    review,
    events: [
      { ts, kind: "run_started", pr },
      { ts: ts + 500, kind: "finalized", review },
    ],
  });
}

let server: Server | null = null;

afterEach(async () => {
  const s = server;
  server = null;
  if (s) await new Promise<void>((resolve) => s.close(() => resolve()));
});

async function serve(count: number): Promise<{ store: MemoryStore; base: string }> {
  const store = new MemoryStore();
  for (let i = 0; i < count; i++) await writeRun(store, i);
  const s = createTraceServer({ store, staticDir: "/nonexistent" });
  server = s;
  await new Promise<void>((resolve) => s.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${(s.address() as { port: number }).port}`;
  return { store, base };
}

/** Every run id in the store, in the order the store lists them. */
async function storeOrder(store: MemoryStore): Promise<string[]> {
  const ids: string[] = [];
  for (let offset = 0; ; offset += 500) {
    const page = await store.listRuns({ limit: 500, offset });
    ids.push(...page.map((r) => r.run_id));
    if (page.length < 500) return ids;
  }
}

describe("trace viewer app.js: the run list pages (#306)", () => {
  it("0 runs: an empty list and nothing more to load", async () => {
    const { base } = await serve(0);
    const v = new Viewer(base);
    await v.loadFirst();
    expect(v.err).toBeNull();
    expect(v.list).toEqual({ runs: [], nextOffset: 0, hasMore: false });
    expect(v.requests).toHaveLength(1);
  });

  // With one page or less the screen is what it was: the rows of the request
  // the viewer used to make, under the heading it used to print.
  it.each([1, 49, 50])("%i runs: the rows and heading of the old single request", async (n) => {
    const { base } = await serve(n);
    const v = new Viewer(base);
    await v.loadFirst();
    const old = (await (await fetch(base + "/api/runs?limit=50")).json()) as { runs: RunSummary[] };
    expect(v.list?.runs).toEqual(old.runs);
    expect(v.heading).toBe(`Runs (${old.runs.length})`);
    expect(v.heading).toBe(`Runs (${n})`);
    expect(v.list?.hasMore).toBe(false);
    expect(v.requests).toHaveLength(1);
  });

  it("51 runs: the first page is 50, says older runs exist, and one more load ends it", async () => {
    const { store, base } = await serve(51);
    const all = await storeOrder(store);
    const v = new Viewer(base);
    await v.loadFirst();
    expect(v.ids).toEqual(all.slice(0, 50));
    expect(v.list?.hasMore).toBe(true);
    expect(v.heading).toBe("Runs (newest 50 shown; older runs not loaded)");
    expect(v.heading).not.toBe("Runs (50)");

    await v.loadOlder();
    expect(v.ids).toEqual(all);
    expect(v.list?.hasMore).toBe(false);
    expect(v.heading).toBe("Runs (51)");
    expect(v.err).toBeNull();
    expect(v.olderErr).toBeNull();
  });

  it("120 runs: three loads reach every run, in the store's order, once each", async () => {
    const { store, base } = await serve(120);
    const all = await storeOrder(store);
    expect(all).toHaveLength(120);
    const v = new Viewer(base);

    await v.loadFirst();
    expect(v.ids).toEqual(all.slice(0, 50));
    expect(v.heading).toBe("Runs (newest 50 shown; older runs not loaded)");

    await v.loadOlder();
    expect(v.ids).toEqual(all.slice(0, 100));
    expect(v.list?.hasMore).toBe(true);
    expect(v.heading).toBe("Runs (newest 100 shown; older runs not loaded)");

    await v.loadOlder();
    expect(v.ids).toEqual(all);
    expect(v.ids).toContain("run-00000");
    expect(v.list?.hasMore).toBe(false);
    expect(v.heading).toBe("Runs (120)");
    expect(v.requests).toEqual([
      "/api/runs?limit=51&offset=0",
      "/api/runs?limit=51&offset=50",
      "/api/runs?limit=51&offset=100",
    ]);
  });

  it("an exact multiple of the page (100 runs) ends without an empty extra page", async () => {
    const { store, base } = await serve(100);
    const v = new Viewer(base);
    await v.loadFirst();
    expect(v.list?.hasMore).toBe(true);
    await v.loadOlder();
    expect(v.ids).toEqual(await storeOrder(store));
    expect(v.list?.hasMore).toBe(false);
    expect(v.heading).toBe("Runs (100)");
  });

  it("the request asks for one row more than it shows, inside the server's limit", async () => {
    const { base } = await serve(60);
    const v = new Viewer(base);
    await v.loadFirst();
    const body = (await (await fetch(base + v.requests[0])).json()) as {
      runs: unknown[];
      limit: number;
      offset: number;
    };
    // The server echoes the window it used: 51 was honoured, not clamped.
    expect(body.limit).toBe(v.pageSize + 1);
    expect(body.runs).toHaveLength(v.pageSize + 1);
    expect(v.list?.runs).toHaveLength(v.pageSize);
  });
});

describe("trace viewer app.js: runs that arrive between two page loads (#306)", () => {
  it.each([1, 3, 50])(
    "%i new run(s) after the first page: no row twice, no older run skipped",
    async (arrivals) => {
      const { store, base } = await serve(120);
      const before = await storeOrder(store);
      const v = new Viewer(base);
      await v.loadFirst();
      // Newer than everything listed, so each shifts every older run one
      // offset down and the next page starts on rows already shown.
      for (let i = 0; i < arrivals; i++) await writeRun(store, 1000 + i, "late");

      for (let clicks = 0; v.list?.hasMore; clicks++) {
        if (clicks > 10) throw new Error("the list never reported its end");
        await v.loadOlder();
      }
      expect(new Set(v.ids).size, "no run id is listed twice").toBe(v.ids.length);
      // Every run that existed at the first load is listed, in order. The late
      // runs sort above the first page, which is not refetched, so they are
      // absent until a reload.
      expect(v.ids).toEqual(before);
      expect(v.heading).toBe("Runs (120)");
    },
  );

  it("more new runs than a page: still no row twice and no older run skipped", async () => {
    const { store, base } = await serve(120);
    const before = await storeOrder(store);
    const v = new Viewer(base);
    await v.loadFirst();
    for (let i = 0; i < 70; i++) await writeRun(store, 1000 + i, "late");

    for (let clicks = 0; v.list?.hasMore; clicks++) {
      if (clicks > 10) throw new Error("the list never reported its end");
      await v.loadOlder();
    }
    expect(new Set(v.ids).size, "no run id is listed twice").toBe(v.ids.length);
    expect(v.ids.filter((id) => id.startsWith("run-"))).toEqual(before);
    // 70 arrivals push 20 of the late runs past offset 50, where the second
    // page finds them. They are not duplicates, so they are appended where
    // they were fetched: below the first page, although they are newer than it.
    const late = v.ids.filter((id) => id.startsWith("late-"));
    expect(late).toHaveLength(20);
    expect(v.ids.slice(0, 50)).toEqual(before.slice(0, 50));
    expect(v.ids.slice(50, 70)).toEqual(late);
  });
});

describe("trace viewer app.js: a page that fails to load (#306)", () => {
  function failListRuns(store: MemoryStore, when: () => boolean): void {
    const { listRuns } = store;
    store.listRuns = async (q) => {
      if (when()) throw new Error("store is down");
      return listRuns.call(store, q);
    };
  }

  it("the first page: the error takes the screen", async () => {
    const { store, base } = await serve(3);
    failListRuns(store, () => true);
    const v = new Viewer(base);
    await v.loadFirst();
    expect(v.err).toBe("HTTP 500: store is down");
    expect(v.list).toBeNull();
    expect(v.olderErr).toBeNull();
    expect(v.loading).toBe(false);
  });

  it("an older page: the rows shown stay, the error is separate, and a retry works", async () => {
    const { store, base } = await serve(120);
    const all = await storeOrder(store);
    const down = { value: false };
    failListRuns(store, () => down.value);
    const v = new Viewer(base);
    await v.loadFirst();

    down.value = true;
    await v.loadOlder();
    expect(v.olderErr).toBe("HTTP 500: store is down");
    expect(v.err, "the list is not replaced by the full-screen error").toBeNull();
    expect(v.ids).toEqual(all.slice(0, 50));
    expect(v.list?.hasMore).toBe(true);
    expect(v.loading).toBe(false);

    down.value = false;
    await v.loadOlder();
    expect(v.olderErr).toBeNull();
    expect(v.ids).toEqual(all.slice(0, 100));
  });

  it("past the server's offset cap: an error, not a button that adds nothing", async () => {
    // `/api/runs` clamps `offset` to 10,000 and echoes the offset it used. A
    // request past the cap is answered with the page at the cap again.
    const { store, base } = await serve(10_120);
    const all = await storeOrder(store);
    const v = new Viewer(base);
    await v.loadFrom({ runs: [], nextOffset: 10_000, hasMore: true });
    expect(v.ids).toEqual(all.slice(10_000, 10_050));
    expect(v.list).toMatchObject({ nextOffset: 10_050, hasMore: true });

    await v.loadOlder();
    expect(v.requests.at(-1)).toBe("/api/runs?limit=51&offset=10050");
    expect(v.olderErr).toBe(
      "the server answered offset 10000 for offset 10050; older runs cannot be listed",
    );
    expect(v.ids).toEqual(all.slice(10_000, 10_050));
    expect(v.heading).toBe("Runs (newest 50 shown; older runs not loaded)");
  });
});

describe("trace viewer app.js: what RunList renders (#306)", () => {
  const runList = code(functionBody("RunList"));

  it("the heading is runsHeading's text, not a bare row count", () => {
    expect(runList).toContain("<h2>${runsHeading(list)}</h2>");
    expect(runList).not.toMatch(/<h2>Runs \(\$\{[\w.]+\.length\}\)<\/h2>/);
  });

  it("the first page is loaded once, on mount", () => {
    expect(runList).toMatch(/useEffect\(\(\) => \{\s*loadPage\(NO_RUNS\);\s*\}, \[\]\);/);
  });

  it("the button is rendered only while older runs exist, and is off during a load", () => {
    const control = runList.match(/\$\{list\.hasMore\n\s*\? html`([\s\S]*?)`\n\s*: null\}/)?.[1];
    expect(control, "the `list.hasMore ? ... : null` block").toBeDefined();
    expect(control).toMatch(/<button disabled=\$\{loading\} onClick=\$\{\(\) => loadPage\(list\)\}>/);
    expect(control).toContain("Load older runs");
    expect(control).toContain("Failed to load older runs: ${olderErr}");
    expect(runList.match(/<button/g)).toHaveLength(1);
  });

  it("an empty store still reads as before", () => {
    expect(runList).toContain('<div class="empty">No runs persisted yet.</div>');
  });

  it("index.html styles the control by class, as #221 requires", () => {
    const indexHtml = readFileSync(path.resolve(__dirname, "../../src/ui/index.html"), "utf8");
    expect(indexHtml).toContain(".older-runs button {");
    expect(runList).not.toMatch(/style=/);
  });
});
