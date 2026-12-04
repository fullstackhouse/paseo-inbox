import { describe, expect, it } from "vitest";
import { applyWorkspaceChange, idsWhere, isShown, isSnoozed, isWorking } from "../shared/workspaces";

describe("idsWhere", () => {
  it("keeps workspaces with snoozedAt set", () => {
    const ids = idsWhere([
      { id: "a", snoozedAt: "2026-11-09T10:00:00Z" },
      { id: "b", snoozedAt: null },
      { id: "c" },
    ], isSnoozed);
    expect([...ids]).toEqual(["a"]);
  });

  it("keeps workspaces in the sidebar: not background, not being archived", () => {
    const ids = idsWhere([{ id: "a" }, { id: "b", background: false, archivingAt: null }, { id: "c", background: true }, { id: "d", archivingAt: "2026-11-09T10:00:00Z" }], isShown);
    expect([...ids]).toEqual(["a", "b"]);
  });

  it("keeps workspaces where an agent is working", () => {
    expect([...idsWhere([{ id: "a", status: "running" }, { id: "b", status: "done" }, { id: "c" }], isWorking)]).toEqual(["a"]);
  });
});

describe("applyWorkspaceChange", () => {
  const ids = new Set(["a"]);

  it("adds a workspace when its snooze starts and drops it when the snooze ends", () => {
    expect([...applyWorkspaceChange(ids, { kind: "upsert", workspace: { id: "b", snoozedAt: "2026-11-09T10:00:00Z" } }, isSnoozed)]).toEqual(["a", "b"]);
    expect([...applyWorkspaceChange(ids, { kind: "upsert", workspace: { id: "a", snoozedAt: null } }, isSnoozed)]).toEqual([]);
  });

  it("treats a host without snooze fields as not snoozed", () => {
    expect([...applyWorkspaceChange(ids, { kind: "upsert", workspace: { id: "a" } }, isSnoozed)]).toEqual([]);
  });

  it("drops removed workspaces", () => {
    expect([...applyWorkspaceChange(ids, { kind: "remove", id: "a" }, isSnoozed)]).toEqual([]);
  });

  it("returns the same set when nothing changes", () => {
    expect(applyWorkspaceChange(ids, { kind: "upsert", workspace: { id: "b" } }, isSnoozed)).toBe(ids);
    expect(applyWorkspaceChange(ids, { kind: "upsert", workspace: { id: "a", snoozedAt: "2026-11-09T10:00:00Z" } }, isSnoozed)).toBe(ids);
  });

  it("follows a workspace into the sidebar and back out", () => {
    const shown = applyWorkspaceChange(new Set(), { kind: "upsert", workspace: { id: "a", background: false } }, isShown);
    expect([...shown]).toEqual(["a"]);
    expect([...applyWorkspaceChange(shown, { kind: "upsert", workspace: { id: "a", background: true } }, isShown)]).toEqual([]);
  });
});
