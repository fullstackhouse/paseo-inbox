import { copyFileSync, existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";

const FileSchema = z.record(z.string(), z.boolean());

/**
 * Each inbox agent's own trust decision, kept apart from the runs: a run can be replaced or forgotten
 * while its agent's chat is still open. Untrusted is final; an agent never becomes trusted.
 */
export class AgentTrust {
  private readonly path: string;
  private readonly decisions: Map<string, boolean>;

  constructor(dir: string) {
    this.path = join(dir, "agent-trust.json");
    this.decisions = new Map(Object.entries(this.load()));
  }

  /** Undefined when there's no decision; for an inbox agent that means untrusted. */
  get(agentId: string): boolean | undefined {
    return this.decisions.get(agentId);
  }

  record(agentId: string, trusted: boolean): void {
    const known = this.decisions.get(agentId);
    if (known === false || known === trusted) return;
    this.decisions.set(agentId, trusted);
    try {
      writeFileSync(`${this.path}.tmp`, JSON.stringify(Object.fromEntries(this.decisions)));
      renameSync(`${this.path}.tmp`, this.path);
    } catch (error) {
      // The decision still holds in this process. A restart takes it from the saved run, if there still is one.
      console.error("saving agent trust failed", error);
    }
  }

  /** A damaged file counts as no decisions; a copy stays beside it when possible, since the next save overwrites it. */
  private load(): Record<string, boolean> {
    if (!existsSync(this.path)) return {};
    try {
      return FileSchema.parse(JSON.parse(readFileSync(this.path, "utf8")));
    } catch (error) {
      console.error("agent trust: unreadable, so counting no decisions", error);
      // Never fatal: without this plugin's hooks nothing is gated.
      try {
        copyFileSync(this.path, `${this.path}.unreadable-${Date.now()}`);
      } catch (copyError) {
        console.error("agent trust: couldn't copy the unreadable file aside", copyError);
      }
      return {};
    }
  }
}
