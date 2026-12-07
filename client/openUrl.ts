import { openExternalUrl } from "@getpaseo/plugin/client";

/** Opens a link in the user's own browser: the system browser on desktop, the phone's browser on phones. */
export function openUrl(url: string): void {
  void openExternalUrl(url);
}
