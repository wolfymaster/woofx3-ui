import { type ManualRunOrigin, TEST_RUN_ORIGIN } from "@shared/manual-run-origin";
import { useEngineScope } from "@/engine/context";
import { usePublishTestEventRequest, useSimulateTwitchEventRequest } from "@/engine/hooks/use-test-events";
import { useToast } from "@/hooks/use-toast";
import { useLogger } from "@/lib/logger-context";
import { TEST_EVENT_PUBLISH_TIMEOUT_MS, withinTimeout } from "@/lib/test-event-outcome";
import type { TriggerPreset } from "@/lib/workflow-presets";
import { presetPlatform, SIMULATED_PLATFORM } from "@/lib/workflow-test-run";

/**
 * Returns a callback that fires a test event for a trigger at the currently
 * selected woofx3 instance. Used by the test-event sheet on the Alerts screen
 * and by a workflow's Test run sheet.
 *
 * Resolves to the correlation key it minted, or null when nothing was
 * published. The key is generated here, before the call, so the caller can
 * subscribe to the outcome before the run exists — and so a lost response
 * cannot strand an event whose result nobody can find.
 *
 * Only failures of the call itself are toasted, including an engine that
 * refuses the event or does not answer within TEST_EVENT_PUBLISH_TIMEOUT_MS,
 * so the form firing it always settles. What the event went on to
 * cause is decided afterwards in another process and reaches the caller
 * through that key, so a toast cannot report it and deliberately does not try.
 *
 * `origin` is what the runs the event starts are tagged with, which decides
 * whether the engine records them; see convex/lib/manualRunOrigin.ts. A test
 * run is recorded, so the alert it plays links to a run that exists.
 *
 * Twitch and any-platform triggers go through `simulateTwitchEvent`, which stamps
 * `platform: "twitch"` so the event is identical to a real one and passes
 * `${trigger.platform}` filters. Anything else is published as-is — there is no
 * simulator for other platforms.
 */
export function useFireTestEvent() {
  const logger = useLogger();
  const { instanceId } = useEngineScope();
  const simulateTwitchEvent = useSimulateTwitchEventRequest();
  const publishEvent = usePublishTestEventRequest();
  const { toast } = useToast();

  return async function fireTestEvent(
    preset: TriggerPreset,
    eventData: object,
    origin: ManualRunOrigin = TEST_RUN_ORIGIN
  ): Promise<string | null> {
    if (!instanceId) {
      toast({
        variant: "destructive",
        title: "No woofx3 selected",
        description: "Pick a woofx3 from your profile menu before sending a test event.",
      });
      return null;
    }
    const eventType = preset.event;
    if (!eventType) {
      toast({
        variant: "destructive",
        title: "Nothing to fire",
        description: `${preset.name} can't be tested here.`,
      });
      return null;
    }
    const fire = presetPlatform(preset) === SIMULATED_PLATFORM ? simulateTwitchEvent : publishEvent;
    const triggerId = crypto.randomUUID();
    try {
      const published = await withinTimeout(
        fire({ eventType, eventData, triggerId, triggeredBy: origin }),
        TEST_EVENT_PUBLISH_TIMEOUT_MS,
        "woofx3 didn't answer. Make sure it's running, then try again."
      );
      if (!published.success) {
        toast({ variant: "destructive", title: "Couldn't send the test event", description: "Try again." });
        return null;
      }
      return triggerId;
    } catch (err) {
      logger.error("Could not send the test event", { error: err, eventType });
      toast({
        variant: "destructive",
        title: "Couldn't send the test event",
        description: "Try again.",
      });
      return null;
    }
  };
}
