import { SettingsSelect } from "@getpaseo/plugin/client/ui";
import { useEffect, useState } from "react";
import { listProfiles, profileChoices } from "../shared/profile";
import { useRpc } from "./rpc";

/** Picks one of the host's agent profiles, or none. Saves the id, so renaming a profile keeps it. */
export function ProfileSelect({ value, hint, disabled, onSave }: { value: string | undefined; hint: string; disabled?: boolean; onSave: (profile: string | undefined) => void }) {
  const load = useRpc(listProfiles);
  const [profiles, setProfiles] = useState<{ id: string; name: string }[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    load({}).then(
      (result) => setProfiles(result.profiles),
      (caught) => setError(caught instanceof Error ? caught.message : String(caught)),
    );
  }, [load]);
  // Until the list is here, the saved profile would wrongly show as not found.
  if (!profiles && !error) return null;
  const choices = profileChoices(profiles ?? [], value);
  return <SettingsSelect label="Agent profile" hint={error ? `Couldn't read this host's profiles: ${error}` : hint} value={choices.value} options={choices.options} disabled={disabled || Boolean(error)} onValueChange={(next) => onSave(next || undefined)} />;
}
