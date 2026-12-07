import * as sdk from "@getpaseo/plugin/client";
import type { PluginRpcContract } from "@getpaseo/plugin";
import { createContext, createElement, useCallback, useContext, type ReactNode } from "react";
import type { input as ZodInput, output as ZodOutput, ZodType } from "zod";
import { untagInput } from "../shared/hosts";

type RpcClient = {
  rpc<InputSchema extends ZodType, OutputSchema extends ZodType>(contract: PluginRpcContract<InputSchema, OutputSchema>, input: ZodInput<InputSchema>): Promise<ZodOutput<OutputSchema>>;
};
// COMPAT(pluginRpcOnHost): FSH Paseo from fullstackhouse/paseo#347 calls this plugin's RPCs on a named host; typed
// locally until the npm SDK has it. Without it the Inbox shows the rendering host only. Remove after 2027-03-01.
const getPluginRpc = (sdk as { getPluginRpc?: (serverId: string) => RpcClient }).getPluginRpc;

/** The host whose inbox a subtree shows (a review in the split view); null is the rendering host. */
const HostScope = createContext<string | null>(null);
export const HostScopeProvider = ({ serverId, children }: { serverId: string | null; children: ReactNode }) => createElement(HostScope.Provider, { value: serverId }, children);
export const useHostScope = () => useContext(HostScope);

export function onHost(serverId: string): RpcClient {
  if (!getPluginRpc) throw new Error("This Paseo can't reach the Inbox on other hosts. Update the app.");
  return getPluginRpc(serverId);
}

/**
 * `useRpc` that goes to the right host: the scope's (`HostScopeProvider`), else the host a tagged `runId` or
 * `itemKey` in the input names, else the rendering host. Tagged ids reach their host untagged.
 */
export function useRpc<InputSchema extends ZodType, OutputSchema extends ZodType>(contract: PluginRpcContract<InputSchema, OutputSchema>): (input: ZodInput<InputSchema>) => Promise<ZodOutput<OutputSchema>> {
  const local = sdk.useRpc(contract);
  const scope = useHostScope();
  return useCallback(
    (raw: ZodInput<InputSchema>) => {
      const { serverId, input } = untagInput(raw);
      const target = scope ?? serverId;
      return target ? onHost(target).rpc(contract, input) : local(input);
    },
    [contract, local, scope],
  );
}

export const canReachHosts = Boolean(getPluginRpc);
