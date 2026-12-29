import { defineSettings } from "@getpaseo/plugin";
import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";
import { ConfigSchema } from "./inbox";

const OLD_DEFAULT_PROVIDER = "claude/claude-opus-5-5";

/**
 * Version 1 saved every field at once, so its default model was stored for people who never chose one.
 * They move to the current default; a pin on another model stays.
 */
function migrateSettings(values: unknown, fromVersion: number): unknown {
  if (fromVersion !== 1 || typeof values !== "object" || values === null) return values;
  if (!("provider" in values) || values.provider !== OLD_DEFAULT_PROVIDER) return values;
  return { ...values, provider: "claude/opus" };
}

/** The inbox's configuration in Paseo's own settings store; the same shape as the legacy inbox.json. */
export const inboxSettings = defineSettings({ id: "inbox", scope: "host", version: 2, schema: ConfigSchema, migrate: migrateSettings });

/** The legacy ~/.paseo/inbox.json, if any, so the settings screen can import it. */
export const readLegacyConfig = defineRpc({
  name: "inbox.legacy_config",
  input: z.object({}),
  output: z.object({ path: z.string(), config: ConfigSchema.nullable(), error: z.string().nullable() }),
});
