/**
 * SCHEMA.md's capture command produces what the fixtures and the validator expect (#165).
 *
 * It read `--jq '<pr-fields>'` (a jq parse error) and pointed at a shape in
 * docs/use-case.md that never existed; the raw API object fails validation
 * (`pr.base must be a string, got object`). And its merge kept `files: .[1]`,
 * the first page only: `--paginate` prints one array per page (with
 * `?per_page=10` a 35-file PR kept 10). Verified for the PR by capturing
 * vsas#6 with these commands: validate ok, findings=0, same keys and the same
 * 35 files in order as the committed fixture.
 */
import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { validateFixture } from "../src/eval/validate.js";

const DIR = path.resolve(__dirname, "..", "fixtures", "sample-prs");
const schema = readFileSync(path.join(DIR, "SCHEMA.md"), "utf8");
const block = schema.slice(schema.indexOf("## Capture command"));

function prShapeKeys(): string[] {
  const m = block.match(/pulls\/<N> \\\s*\n\s*--jq '\{([^}]*)\}'/);
  expect(m, "the PR --jq shape is spelled out").not.toBeNull();
  return (m?.[1] ?? "")
    .split(",")
    .map((part) => (part.split(":")[0] ?? "").trim());
}

describe("SCHEMA.md capture command (#165)", () => {
  it("has no placeholder inside a --jq expression", () => {
    for (const expr of block.matchAll(/--jq '([^']*)'/g)) {
      expect(expr[1]).not.toMatch(/<[^>]+>/);
    }
  });

  it("the documented PR shape has exactly every committed fixture's pr keys", () => {
    const keys = prShapeKeys().sort();
    // The PR fixtures, not their `.golden.json` review labels.
    const fixtures = readdirSync(DIR).filter(
      (f) => f.endsWith(".json") && !f.endsWith(".golden.json"),
    );
    expect(fixtures).toHaveLength(2);
    expect(fixtures.length).toBeGreaterThan(0);
    for (const f of fixtures) {
      const pr = JSON.parse(readFileSync(path.join(DIR, f), "utf8")).pr;
      expect(Object.keys(pr).sort(), f).toEqual(keys);
    }
  });

  it("merges every page of files, not the first", () => {
    expect(block).toContain("files: (.[1:] | add)");
    expect(block).not.toContain("files: .[1]}");
  });
});

/**
 * The block ends with `npm run validate`, so what its jq programs produce has
 * to validate (#304). GitHub returns `body: null` for a PR with no description
 * and the validator wants a string, so the block failed at its own last line.
 *
 * The three jq programs are read out of SCHEMA.md and run by `jq`; nothing
 * about them is retyped here. `gh api --jq` applies the filter to each page
 * and prints one result per page, which `runCapture` reproduces by running
 * the files program once per page.
 */
function program(re: RegExp, what: string): string {
  const m = block.match(re);
  expect(m, `the capture block has ${what}`).not.toBeNull();
  return m?.[1] ?? "";
}

function jq(args: string[], input: string): string {
  const r = spawnSync("jq", args, { input, encoding: "utf8" });
  if (r.error) throw new Error(`jq could not be run: ${r.error.message}`);
  expect(r.status, r.stderr).toBe(0);
  return r.stdout;
}

/** A PR as `GET /repos/{owner}/{repo}/pulls/{n}` returns it, trimmed to a few keys. */
function rawPr(body: string | null): Record<string, unknown> {
  return {
    url: "https://api.github.com/repos/octocat/Hello-World/pulls/7",
    id: 1,
    number: 7,
    title: "Update the greeting",
    body,
    state: "open",
    locked: false,
    merged: false,
    user: { login: "octocat" },
    base: { ref: "main", sha: "a".repeat(40), repo: { full_name: "octocat/Hello-World" } },
    head: { ref: "greeting", sha: "b".repeat(40), repo: { full_name: "octocat/Hello-World" } },
    additions: 4,
    deletions: 2,
    changed_files: 4,
    commits: 1,
    html_url: "https://github.com/octocat/Hello-World/pull/7",
    created_at: "2026-01-02T03:04:05Z",
    updated_at: "2026-01-02T03:04:05Z",
  };
}

/** One entry of `GET .../pulls/{n}/files`; GitHub leaves `patch` out for a binary file. */
function rawFile(filename: string, status: string, patch?: string): Record<string, unknown> {
  return {
    sha: "c".repeat(40),
    filename,
    status,
    additions: 1,
    deletions: 0,
    changes: 1,
    blob_url: `https://github.com/octocat/Hello-World/blob/x/${filename}`,
    raw_url: `https://github.com/octocat/Hello-World/raw/x/${filename}`,
    contents_url: `https://api.github.com/repos/octocat/Hello-World/contents/${filename}`,
    ...(patch === undefined ? {} : { patch }),
  };
}

const PAGES = [
  [rawFile("README", "modified", "@@ -1 +1 @@\n-Hello\n+Hello!"), rawFile("logo.png", "added")],
  [rawFile("OLD", "removed", "@@ -1 +0,0 @@\n-x"), rawFile("NEW", "renamed", "@@ -1 +1 @@\n-a\n+b")],
];

function runCapture(pr: Record<string, unknown>): Record<string, any> {
  const prProgram = program(/pulls\/<N> \\\s*\n\s*--jq '([^']*)'/, "a PR --jq program");
  const filesProgram = program(
    /pulls\/<N>\/files --paginate \\\s*\n\s*--jq '([^']*)'/,
    "a files --jq program",
  );
  const merge = program(/\njq -s '([^']*)'/, "a jq -s merge program");
  expect(merge).toContain('"<owner>/<repo>"');

  const prJson = jq([prProgram], JSON.stringify(pr));
  const filesJson = PAGES.map((page) => jq([filesProgram], JSON.stringify(page))).join("");
  // `jq -s` over the two files, in the order the block names them.
  const out = jq(["-s", merge.replace("<owner>/<repo>", "octocat/Hello-World")], prJson + filesJson);
  return JSON.parse(out);
}

async function validateCaptured(fixture: unknown) {
  const dir = mkdtempSync(path.join(os.tmpdir(), "capture-command-"));
  try {
    const file = path.join(dir, "captured.json");
    writeFileSync(file, JSON.stringify(fixture));
    return await validateFixture(file);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

it("the documented PR projection turns a missing description into a string (#304)", () => {
  expect(program(/pulls\/<N> \\\s*\n\s*--jq '([^']*)'/, "a PR --jq program")).toContain(
    'body: (.body // "")',
  );
});

const HAVE_JQ = spawnSync("jq", ["--version"], { encoding: "utf8" }).status === 0;
// Without jq these cannot run, and a developer machine may not have it. CI's
// runner does; if it ever stops, the block runs anyway and fails in `jq()`
// instead of skipping where nobody would notice.
const SKIP = !HAVE_JQ && !process.env.CI;

describe.skipIf(SKIP)("SCHEMA.md capture command, run with jq (skipped when jq is not installed) (#304)", () => {
  it("a PR with no description (body: null) captures to a fixture that validates", async () => {
    const fixture = runCapture(rawPr(null));
    expect(fixture.pr.body).toBe("");
    const report = await validateCaptured(fixture);
    expect(report.findings).toEqual([]);
    expect(report.ok).toBe(true);
  });

  it("a real description is kept as it is", async () => {
    const body = "Fixes the greeting.\n\n- [x] tested\n";
    const fixture = runCapture(rawPr(body));
    expect(fixture.pr.body).toBe(body);
    expect((await validateCaptured(fixture)).findings).toEqual([]);
  });

  it("an empty description stays empty", () => {
    expect(runCapture(rawPr("")).pr.body).toBe("");
  });

  it("produces the schema's envelope: branch refs, every page of files, null for a missing patch", async () => {
    const fixture = runCapture(rawPr("x"));
    expect(Object.keys(fixture)).toEqual(["schema_version", "source", "repo", "pr", "files"]);
    expect(fixture.repo).toBe("octocat/Hello-World");
    expect(fixture.pr.base).toBe("main");
    expect(fixture.pr.head).toBe("greeting");
    expect(Object.keys(fixture.pr).sort()).toEqual(prShapeKeys().sort());
    expect(fixture.files.map((f: { filename: string }) => f.filename)).toEqual([
      "README",
      "logo.png",
      "OLD",
      "NEW",
    ]);
    expect(fixture.files[1].patch).toBeNull();
    expect((await validateCaptured(fixture)).findings).toEqual([]);
  });
});
