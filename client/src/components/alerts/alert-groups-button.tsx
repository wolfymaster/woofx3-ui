import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useWorkflowGroupsSupported } from "@/engine/hooks/use-workflow-groups";
import { useWorkflow } from "@/engine/hooks/use-workflows";
import { InlineGroupPicker } from "./trigger-workflow-groups";

/** Puts a saved alert in groups, which switch several alerts on and off together. Takes effect at once. */
export function AlertGroupsButton({ engineWorkflowId }: { engineWorkflowId: string }) {
  const isSupported = useWorkflowGroupsSupported();
  const workflow = useWorkflow(engineWorkflowId);
  if (!isSupported || !workflow) {
    return null;
  }
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="ghost" data-testid="builder-groups">
          Groups
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-64">
        <InlineGroupPicker workflows={[workflow]} />
      </PopoverContent>
    </Popover>
  );
}
