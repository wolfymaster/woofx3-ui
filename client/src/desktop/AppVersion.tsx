import { getVersion } from "@tauri-apps/api/app";
import { useEffect, useState } from "react";
import { useLogger } from "@/lib/logger-context";

/** The desktop app's own version, for the status bar beside the engine's. */
export default function AppVersion() {
  const logger = useLogger();
  const [version, setVersion] = useState<string | null>(null);
  useEffect(() => {
    getVersion().then(setVersion, (err: unknown) => {
      logger.error("Couldn't read the app's version from the host", { error: err });
    });
  }, [logger]);
  if (!version) {
    return null;
  }
  return (
    <span className="text-muted-foreground font-mono" data-testid="status-app-version">
      app v{version}
    </span>
  );
}
