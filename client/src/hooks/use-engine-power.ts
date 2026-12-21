import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { useAction } from "convex/react";
import { useState } from "react";
import { useAwakeHours } from "@/hooks/use-awake-hours";
import { toast } from "@/hooks/use-toast";
import { actionErrorMessage } from "@/lib/action-error";
import { isHoursExhausted, isSubscriptionRequired } from "@/lib/awake-hours-view";

/** The shared awake-hours reading of an engine with the way to wake it or put it to sleep. */
export function useEnginePower(instanceId: Id<"instances">) {
  const setPower = useAction(api.awakeHours.setPower);
  const extendIdleSleep = useAction(api.awakeHours.extendIdleSleepBy);
  const { snapshot, setPowerState, setIdleSleepAt } = useAwakeHours(instanceId);
  const [changing, setChanging] = useState(false);
  const [subscriptionRequired, setSubscriptionRequired] = useState(false);
  const [hoursExhausted, setHoursExhausted] = useState(false);

  async function requestPower(power: "awake" | "asleep") {
    setChanging(true);
    try {
      const { powerState: next } = await setPower({ instanceId, power });
      setPowerState(next);
      setSubscriptionRequired(false);
      setHoursExhausted(false);
    } catch (error) {
      setSubscriptionRequired(isSubscriptionRequired(error));
      setHoursExhausted(isHoursExhausted(error));
      toast({ title: "Couldn't change your woofx3", description: actionErrorMessage(error), variant: "destructive" });
    } finally {
      setChanging(false);
    }
  }

  async function requestExtend(hours: 1 | 2 | 4 | 8) {
    setChanging(true);
    try {
      const { idleSleepAt } = await extendIdleSleep({ instanceId, hours });
      setIdleSleepAt(idleSleepAt);
    } catch (error) {
      toast({ title: "Couldn't extend your woofx3", description: actionErrorMessage(error), variant: "destructive" });
    } finally {
      setChanging(false);
    }
  }

  return { snapshot, changing, subscriptionRequired, hoursExhausted, requestPower, requestExtend };
}
