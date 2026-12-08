/**
 * `validateGolden` checks the review-level fields of a golden with
 * `post_review_comment`'s own review schema (#301).
 *
 * #294 did this for each finding. The review's `summary` was still checked
 * for type only, so `{"summary": "", "findings": [], "recommendation":
 * "approve"}` validated clean (`ok ... findings=0`, rc 0 on origin/main
 * 17ccd89) and the tool refused it with `input_validation`.
 *
 * Differential, like the #294 test: every single-field mutant the validator
 * accepts must be one the tool's input schema accepts, and the reverse.
 */
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { validateGolden } from "../../src/eval/validate.js";
import { postReviewCommentTool, reviewSchema } from "../../src/tools/post-review-comment.js";

const FIXTURES = path.join(__dirname, "..", "..", "fixtures", "sample-prs");
const PR = { owner: "o", repo: "r", number: 1 };
const BASE = {
  summary: "s",
  findings: [{ severity: "nit", message: "m" }],
  recommendation: "approve",
};

let dir: string;

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "aop-golden-review-"));
});

afterAll(async () => {
  await rm(dir, { recursive: true, force: true });
});

let n = 0;
async function validateReview(review: unknown) {
  const p = path.join(dir, `g${n++}.golden.json`);
  await writeFile(p, JSON.stringify({ golden_review: review }));
  return validateGolden(p);
}

/** What the tool itself says about this review, through its real input schema. */
const toolAccepts = (review: object) =>
  postReviewCommentTool.inputSchema.safeParse({ ...PR, ...review }).success;

describe("validateGolden refuses a review post_review_comment refuses (#301)", () => {
  it("an empty summary is one finding at golden_review.summary", async () => {
    const review = { ...BASE, summary: "" };
    expect(toolAccepts(review)).toBe(false);
    const r = await validateReview(review);
    expect(r.ok).toBe(false);
    expect(r.findings.map((f) => [f.code, f.jsonPath])).toEqual([
      ["golden_review.summary_invalid", "golden_review.summary"],
    ]);
    // The recommendation validated, so the report still carries it.
    expect(r.recommendation).toBe("approve");
  });

  it("the issue's own golden: empty summary, no findings", async () => {
    const r = await validateReview({ summary: "", findings: [], recommendation: "approve" });
    expect(r.findings.map((f) => f.jsonPath)).toEqual(["golden_review.summary"]);
  });

  // Controls: green before and after.
  it("accepts a one-character and a whitespace-only summary, as the tool does", async () => {
    for (const summary of ["s", " "]) {
      const review = { ...BASE, summary };
      expect(toolAccepts(review)).toBe(true);
      expect((await validateReview(review)).findings).toEqual([]);
    }
  });

  it("accepts every committed golden", async () => {
    const names = (await readdir(FIXTURES)).filter((f) => f.endsWith(".golden.json"));
    expect(names.length).toBeGreaterThanOrEqual(2);
    for (const name of names) {
      expect((await validateGolden(path.join(FIXTURES, name))).findings).toEqual([]);
    }
  });

  // Fields the hand-written checks already report keep their one existing code.
  it.each([
    ["numeric summary", { ...BASE, summary: 5 }, "golden_review.summary_wrong_type"],
    ["missing summary", { findings: [], recommendation: "approve" }, "golden_review.summary_missing"],
    ["unknown recommendation", { ...BASE, recommendation: "lgtm" }, "recommendation_wrong_value"],
    ["numeric recommendation", { ...BASE, recommendation: 5 }, "golden_review.recommendation_wrong_type"],
    ["findings not an array", { ...BASE, findings: "x" }, "findings_not_array"],
    ["missing findings", { summary: "s", recommendation: "approve" }, "golden_review.findings_missing"],
  ] as [string, object, string][])("%s is one finding, under its existing code", async (_name, review, code) => {
    const r = await validateReview(review);
    expect(r.findings.map((f) => f.code)).toEqual([code]);
  });

  it("a bad finding is still reported once, at the finding", async () => {
    const r = await validateReview({ ...BASE, findings: [{ severity: "nit", message: "" }] });
    expect(r.findings.map((f) => f.jsonPath)).toEqual(["golden_review.findings[0].message"]);
  });

  it("an empty summary and a bad finding are both reported", async () => {
    const r = await validateReview({ ...BASE, summary: "", findings: [{ severity: "nit", message: "" }] });
    expect(r.findings.map((f) => f.jsonPath).sort()).toEqual([
      "golden_review.findings[0].message",
      "golden_review.summary",
    ]);
  });
});

describe("what validateGolden accepts at review level, post_review_comment can post (#301)", () => {
  const VALUES: unknown[] = [null, 0, 1.5, "", " ", "x", "approve", [], [{}], [{ severity: "nit", message: "m" }], {}, true];
  const KEYS = Object.keys(reviewSchema.shape);

  it("walks the three review fields", () => {
    expect(KEYS.sort()).toEqual(["findings", "recommendation", "summary"]);
  });

  it("every single-field mutant agrees with the tool's input schema", async () => {
    let accepted = 0;
    let refused = 0;
    for (const key of KEYS) {
      for (const value of VALUES) {
        const review = { ...BASE, [key]: value };
        const toolOk = toolAccepts(review);
        const validatorOk = (await validateReview(review)).ok;
        expect(validatorOk, `${key}=${JSON.stringify(value)}`).toBe(toolOk);
        if (toolOk) accepted++;
        else refused++;
      }
      // A key that is absent altogether.
      const { [key]: _dropped, ...without } = BASE as Record<string, unknown>;
      expect((await validateReview(without)).ok, `${key} missing`).toBe(toolAccepts(without));
    }
    // Guards against a table where every mutant lands on one side.
    expect(accepted).toBeGreaterThan(0);
    expect(refused).toBeGreaterThan(0);
  });
});
