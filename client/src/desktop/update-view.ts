import type { UpdateActivity } from "./host";

type Downloading = Extract<UpdateActivity, { kind: "downloading" }>;

/** What the update banner says while a release downloads in the background. */
export function downloadingText(activity: Downloading): string {
  const label = `Downloading woofx3 ${activity.version}`;
  return activity.percent === null ? `${label}…` : `${label}… ${activity.percent}%`;
}
