/// <reference path="../client/link-handler-host.d.ts" />
import type { PluginClientContext, PluginLinkHandlerContext, PluginLinkHandlerContribution } from "@getpaseo/plugin/client";
import { describe, expect, it, vi } from "vitest";
import { setOpenScreen } from "../client/nav";
import { contributePrLinks } from "../client/prLinks";

vi.mock("@getpaseo/plugin/client", () => ({ openExternalUrl: vi.fn() }));

const URL = "https://github.com/acme/shop/pull/7";

async function click(context: Pick<PluginLinkHandlerContext, "workspaceId" | "sourceWorkspace">, reviewLocation: "main" | "explorer" = "main") {
  const open = vi.fn();
  setOpenScreen(open, { explorerTabs: true, reviewLocation: () => reviewLocation });
  let handler: PluginLinkHandlerContribution | undefined;
  contributePrLinks({ addLinkHandler: (added: PluginLinkHandlerContribution) => ((handler = added), () => undefined) } as unknown as PluginClientContext);
  await handler?.open({ url: URL, rpc: vi.fn(), ...context } as unknown as PluginLinkHandlerContext);
  return open.mock.calls;
}

const review = { screenId: "review", params: { pr: "acme/shop#7" } };

describe("a PR link", () => {
  it("opens as a tab of the workspace it was clicked in, on another host too", async () => {
    const sourceWorkspace = { serverId: "other-host", workspaceId: "ws-1" };
    expect(await click({ workspaceId: null, sourceWorkspace })).toEqual([[{ ...review, workspaceId: "ws-1", workspaceServerId: "other-host" }]]);
    expect(await click({ workspaceId: null, sourceWorkspace }, "explorer")).toEqual([
      [{ ...review, workspaceId: "ws-1", workspaceServerId: "other-host", location: "explorer" }],
    ]);
  });

  it("uses the plain workspace id on hosts that don't say where the link was clicked", async () => {
    expect(await click({ workspaceId: "ws-1" })).toEqual([[{ ...review, workspaceId: "ws-1" }]]);
  });

  it("opens over the app outside a workspace", async () => {
    expect(await click({ workspaceId: null, sourceWorkspace: null })).toEqual([[review]]);
  });
});
