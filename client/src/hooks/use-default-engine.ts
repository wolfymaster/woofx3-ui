import { api } from "@convex/_generated/api";
import { useQuery } from "convex/react";
import { useEffect } from "react";
import { useConvexUser } from "@/hooks/use-convex-auth";
import { useInstance } from "@/hooks/use-instance";

const APPLIED_KEY_PREFIX = "woofx3:default-engine-applied:";

/**
 * Opens the engine a new browser session starts on (`access.signInEngine`): the
 * user's default, unless it is paused while another works. Once per session, so
 * a later switch (or a reload) keeps the engine they chose, a paused one
 * included. With no answer the engine used last stays selected.
 */
export function useDefaultEngineOnSignIn() {
  const { user } = useConvexUser();
  const { instance, instances, setInstance, isLoading } = useInstance();
  const start = useQuery(api.access.signInEngine, isLoading ? "skip" : { lastUsedId: instance?._id ?? null });

  useEffect(() => {
    if (!user || start === undefined || start === null || isLoading) {
      return;
    }
    const key = `${APPLIED_KEY_PREFIX}${user._id}`;
    if (sessionStorage.getItem(key)) {
      return;
    }
    sessionStorage.setItem(key, "1");
    const target = start.instanceId;
    if (target && instances.some((engine) => engine?._id === target)) {
      setInstance(target);
    }
  }, [user, start, isLoading, instances, setInstance]);
}
