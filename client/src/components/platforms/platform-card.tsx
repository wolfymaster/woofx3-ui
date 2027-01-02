import { ChevronDown } from "lucide-react";
import { type ReactNode, useState } from "react";
import { IntegrationSettingButton, ModuleSettingsSections } from "@/components/modules/module-detail-panel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import type { ConnectionState } from "@/lib/connection-status";
import type { PlatformCard as PlatformCardModel } from "@/lib/platform-cards";
import { cn } from "@/lib/utils";

const STATE_LABEL: Record<ConnectionState, string> = {
  connected: "Connected",
  degraded: "Needs attention",
  disconnected: "Not connected",
  pending: "Not known",
};

const STATE_CLASS: Record<ConnectionState, string> = {
  connected: "border-green-500/30 text-green-600 dark:text-green-400",
  degraded: "border-amber-500/30 text-amber-600 dark:text-amber-400",
  disconnected: "border-destructive/30 text-destructive",
  pending: "text-muted-foreground",
};

/** An installed platform: how its connection stands, connecting it, and its settings. */
export function PlatformCard({ card, children }: { card: PlatformCardModel; children?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const { moduleId, name, description, connection, connects, settings, receives } = card;
  const opens = settings.length > 0 || receives;
  return (
    <Card data-testid={`platform-${moduleId}`}>
      <Collapsible open={open} onOpenChange={setOpen}>
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 space-y-0">
          <div className="min-w-0 flex-1 basis-60 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <CardTitle className="text-lg">{name}</CardTitle>
              {connection && (
                <Badge variant="outline" className={cn(STATE_CLASS[connection.state])}>
                  {STATE_LABEL[connection.state]}
                </Badge>
              )}
            </div>
            <p className="text-sm text-muted-foreground">{connection?.detail ?? description}</p>
          </div>
          {opens && (
            <CollapsibleTrigger asChild>
              <Button variant="ghost" size="sm" aria-label={`${name} settings`}>
                {settings.length > 0 ? "Settings" : "Web address"}
                <ChevronDown className={cn("ml-1 h-4 w-4 transition-transform", open && "rotate-180")} />
              </Button>
            </CollapsibleTrigger>
          )}
        </CardHeader>
        {(children || connects.length > 0) && (
          <CardContent className="space-y-4">
            {children}
            {connects.map(
              (field) =>
                field.action?.kind === "integration" && (
                  <IntegrationSettingButton key={field.id} moduleId={moduleId} field={field} action={field.action} />
                )
            )}
          </CardContent>
        )}
        <CollapsibleContent>
          <CardContent className="border-t pt-6">
            <ModuleSettingsSections moduleId={moduleId} manifestSettings={settings} />
          </CardContent>
        </CollapsibleContent>
      </Collapsible>
    </Card>
  );
}
