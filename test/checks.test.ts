import { describe, expect, it } from "vitest";
import { latestRuns, runIdOf } from "../shared/checks";
import { summarizeChecks } from "../server/github";

const job = (workflow: string | null, name: string, run: number | null, conclusion: string) => ({ workflow, name, run, conclusion });
const ids = (check: ReturnType<typeof job>) => check;

describe("latestRuns", () => {
  it("keeps only the newest run's job per workflow and job name", () => {
    const checks = [
      job("Auto-merge", "withdraw", 10, "SUCCESS"),
      job("Auto-merge", "automerge", 10, "CANCELLED"),
      job("Auto-merge", "withdraw", 11, "SUCCESS"),
      job("Auto-merge", "automerge", 11, "SKIPPED"),
      job("CI", "test", 9, "SUCCESS"),
    ];
    expect(latestRuns(checks, ids).map((check) => `${check.name}@${check.run}`)).toEqual(["withdraw@11", "automerge@11", "test@9"]);
  });

  it("keeps the same job name in different workflows, and checks without a run", () => {
    const checks = [job("A", "automerge", 5, "SKIPPED"), job("B", "automerge", 3, "FAILURE"), job(null, "Socket", null, "FAILURE"), job("C", "lint", null, "SUCCESS")];
    expect(latestRuns(checks, ids)).toEqual(checks);
  });

  it("reads the run id from an Actions job URL", () => {
    expect(runIdOf("https://github.com/acme/shop/actions/runs/123/job/456")).toBe(123);
    expect(runIdOf("https://socket.example/report")).toBeNull();
    expect(runIdOf(null)).toBeNull();
  });
});

describe("summarizeChecks with a superseded run", () => {
  const url = (run: number) => `https://github.com/acme/shop/actions/runs/${run}/job/1`;
  it("passes when only a replaced run's job was cancelled", () => {
    expect(
      summarizeChecks([
        { name: "automerge", workflowName: "Auto-merge", detailsUrl: url(10), status: "COMPLETED", conclusion: "CANCELLED" },
        { name: "automerge", workflowName: "Auto-merge", detailsUrl: url(11), status: "COMPLETED", conclusion: "SKIPPED" },
        { name: "test", workflowName: "CI", detailsUrl: url(9), status: "COMPLETED", conclusion: "SUCCESS" },
      ]),
    ).toBe("passing");
  });
  it("still fails when the newest run's job failed", () => {
    expect(
      summarizeChecks([
        { name: "test", workflowName: "CI", detailsUrl: url(10), status: "COMPLETED", conclusion: "SUCCESS" },
        { name: "test", workflowName: "CI", detailsUrl: url(11), status: "COMPLETED", conclusion: "FAILURE" },
      ]),
    ).toBe("failing");
  });
});
