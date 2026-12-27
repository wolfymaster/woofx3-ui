import { useState } from "react";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useAnalyticsSettings } from "@/engine/hooks/use-stream-recap";
import { useToast } from "@/hooks/use-toast";
import { actionErrorMessage } from "@/lib/action-error";

/** Whether free trials count as subs. Shows nothing for an engine that cannot be asked or has no such choice. */
export function FreeTrialsSetting() {
  const { read, save } = useAnalyticsSettings();
  const { toast } = useToast();
  const [saving, setSaving] = useState(false);

  if (!read.data) {
    return null;
  }

  const change = async (countFreeTrials: boolean) => {
    setSaving(true);
    try {
      await save({ countFreeTrials });
    } catch (e) {
      toast({ title: "Couldn't save", description: actionErrorMessage(e), variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mb-4 flex items-center justify-between gap-4">
      <div>
        <Label htmlFor="count-free-trials">Count free trials as subs</Label>
        <p className="text-xs text-muted-foreground">
          Alerts play for free trials either way. Changing this doesn't change streams that have already ended.
        </p>
      </div>
      <Switch
        id="count-free-trials"
        checked={read.data.countFreeTrials}
        disabled={saving}
        onCheckedChange={change}
        data-testid="switch-count-free-trials"
      />
    </div>
  );
}
