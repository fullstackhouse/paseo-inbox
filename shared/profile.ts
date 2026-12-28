import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

/** The parts of a host's agent profile a launch uses (Settings → Host → Agent profiles). */
export interface AgentProfile {
  id: string;
  name: string;
  provider: string;
  model?: string;
  modeId?: string;
  thinkingOptionId?: string;
  options?: Record<string, unknown>;
  /** What `options` was called before Paseo 0.15; old profiles still hold it. */
  featureValues?: Record<string, unknown>;
  systemPrompt?: string;
}

/** The host's profiles, for the settings picker. */
export const listProfiles = defineRpc({
  name: "inbox.profiles",
  input: z.object({}),
  output: z.object({ profiles: z.array(z.object({ id: z.string(), name: z.string() })) }),
});

/** Profiles matching an id, else a name in any case (ids survive a rename). */
export function matchProfiles<T extends { id: string; name: string }>(profiles: readonly T[], reference: string): T[] {
  const wanted = reference.trim();
  const byId = profiles.find((profile) => profile.id === wanted);
  return byId ? [byId] : profiles.filter((profile) => profile.name.trim().toLowerCase() === wanted.toLowerCase());
}

/** The profile a setting names. Throws, saying what to fix, when none or several match or it has no model. */
export function findProfile(profiles: readonly AgentProfile[], reference: string): AgentProfile & { model: string } {
  const [found, ...others] = matchProfiles(profiles, reference);
  if (!found) throw new Error(`No agent profile "${reference}" on this host; it has ${profiles.map((profile) => profile.name).join(", ") || "none"}`);
  if (others.length) throw new Error(`Several agent profiles are named "${reference}"; pick one in settings, or use its id`);
  if (!found.model) throw new Error(`Agent profile "${found.name}" has no model; choose one in the profile`);
  return { ...found, model: found.model };
}

/** What a profile sets besides its model and mode. */
export function profileExtras({ thinkingOptionId, options, featureValues, systemPrompt }: AgentProfile) {
  return {
    ...(thinkingOptionId ? { thinkingOptionId } : {}),
    ...(options || featureValues ? { options: { ...featureValues, ...options } } : {}),
    ...(systemPrompt?.trim() ? { systemPrompt } : {}),
  };
}

const OWN_MODEL = "";

/** The picker's options: no profile, each profile, and the saved one when the host no longer has it. */
export function profileChoices(profiles: readonly { id: string; name: string }[], saved: string | undefined): { value: string; options: { label: string; value: string }[] } {
  const options = [{ label: "None", value: OWN_MODEL }, ...profiles.map(({ id, name }) => ({ label: name, value: id }))];
  if (!saved) return { value: OWN_MODEL, options };
  const [match, ...others] = matchProfiles(profiles, saved);
  if (match && !others.length) return { value: match.id, options };
  return { value: saved, options: [...options, { label: `${saved} (${match ? "ambiguous" : "not found"})`, value: saved }] };
}
