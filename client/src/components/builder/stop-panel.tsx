import type { StopSetting } from "@/lib/builder/stop-settings";

/** Everything about one stop that can be changed, each with what it is now. */
export function StopPanel({
  label,
  settings,
  onSetting,
}: {
  label: string;
  settings: readonly StopSetting[];
  onSetting: (fieldId: string) => void;
}) {
  if (settings.length === 0) {
    return null;
  }
  return (
    <section className="flex flex-col gap-2" aria-label={`${label} settings`} data-testid="stop-panel">
      <h3 className="text-sm font-medium text-muted-foreground">{label}</h3>
      <ul className="flex flex-wrap gap-2">
        {settings.map((setting) => (
          <li key={setting.fieldId} className="max-w-full">
            <button
              type="button"
              onClick={() => onSetting(setting.fieldId)}
              className="flex min-h-12 max-w-full flex-col items-start justify-center rounded-lg border bg-card px-3.5 py-1.5 text-left transition-colors hover:border-foreground/25 hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:max-w-72"
              data-testid={`setting-${setting.fieldId}`}
            >
              <span className="text-xs text-muted-foreground">{setting.label}</span>
              <span className="max-w-full truncate font-medium">{setting.said}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
