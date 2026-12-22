import { useEffect, useRef, useState } from "react";
import { useEngineScope } from "@/engine/context";
import { useTwitchViewerRequest } from "@/engine/hooks/use-supporters";
import type { TwitchChannel } from "@/engine/types";
import type { EventSubject } from "@/lib/event-subject";

export type ViewerProfile =
  | { status: "loading" }
  | { status: "found"; channel: TwitchChannel }
  | { status: "missing" }
  | { status: "failed"; error: unknown };

/**
 * Profiles of the Twitch viewers among `subjects`, by platform user id (which
 * does not change when a viewer renames themselves). Each is read once while the
 * caller is mounted on one instance, however many rows name the viewer.
 */
export function useViewerProfiles(subjects: readonly EventSubject[]): ReadonlyMap<string, ViewerProfile> {
  const { instanceId } = useEngineScope();
  const lookUp = useTwitchViewerRequest();
  const [profiles, setProfiles] = useState<ReadonlyMap<string, ViewerProfile>>(new Map());
  const asked = useRef({ instanceId, ids: new Set<string>() });

  useEffect(() => {
    if (asked.current.instanceId !== instanceId) {
      asked.current = { instanceId, ids: new Set() };
      setProfiles(new Map());
    }
    const { ids } = asked.current;
    for (const { platform, viewer } of subjects) {
      if (platform !== "twitch" || ids.has(viewer.id)) {
        continue;
      }
      ids.add(viewer.id);
      const store = (profile: ViewerProfile) => setProfiles((known) => new Map(known).set(viewer.id, profile));
      lookUp({ twitchUserId: viewer.id }).then(
        (channel) => store(channel === null ? { status: "missing" } : { status: "found", channel }),
        (error: unknown) => store({ status: "failed", error })
      );
    }
  }, [subjects, instanceId, lookUp]);

  return profiles;
}
