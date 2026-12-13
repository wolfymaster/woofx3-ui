import { useEffect, useState } from "react";
import { useTwitchViewerRequest } from "@/engine/hooks/use-supporters";
import type { TwitchChannel } from "@/engine/types";
import type { EventSubject } from "@/lib/event-subject";

export type ViewerProfile =
  | { status: "loading" }
  | { status: "found"; channel: TwitchChannel }
  | { status: "missing" }
  | { status: "failed"; error: unknown };

/**
 * The profile of the viewer behind `subject`, read once per viewer while the
 * caller is mounted. Looked up by the platform's user id, which does not
 * change when a viewer renames themselves.
 */
export function useViewerProfile(subject: EventSubject): ViewerProfile {
  const lookUp = useTwitchViewerRequest();
  const [profile, setProfile] = useState<ViewerProfile>({ status: "loading" });
  const viewerId = subject.viewer.id;

  useEffect(() => {
    let current = true;
    setProfile({ status: "loading" });
    lookUp({ twitchUserId: viewerId })
      .then((channel) => current && setProfile(channel === null ? { status: "missing" } : { status: "found", channel }))
      .catch((error: unknown) => current && setProfile({ status: "failed", error }));
    return () => {
      current = false;
    };
  }, [lookUp, viewerId]);

  return profile;
}
