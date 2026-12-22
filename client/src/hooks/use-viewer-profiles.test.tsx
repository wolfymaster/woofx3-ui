import { expect, test } from "bun:test";
import { act, create } from "react-test-renderer";
import { EngineGatewayProvider } from "@/engine/context";
import type { EngineGateway } from "@/engine/gateway";
import { EngineScopeProvider } from "@/engine/scope";
import type { InstanceId } from "@/engine/types";
import type { EventSubject } from "@/lib/event-subject";
import { useViewerProfiles, type ViewerProfile } from "./use-viewer-profiles";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const subject = (id: string, platform: EventSubject["platform"] = "twitch"): EventSubject => ({
  platform,
  viewer: { id, login: id },
});

test("each Twitch viewer is looked up once, others not at all", async () => {
  const asked: string[] = [];
  const lookUp = async ({ twitchUserId }: { twitchUserId: string }) => {
    asked.push(twitchUserId);
    return null;
  };
  // stylegate:ignore ANY-TST-004 reason="the hook reads one gateway member; a full double of EngineGateway would bury it"
  const gateway = { streamOps: { useTwitchViewerRequest: () => lookUp } } as unknown as EngineGateway;
  const instanceId = "instance-1" as InstanceId;
  const scope = { instanceId, optimisticInstanceId: instanceId, isInstanceLoading: false };
  let latest: ReadonlyMap<string, ViewerProfile> = new Map();
  function Probe({ subjects }: { subjects: EventSubject[] }) {
    latest = useViewerProfiles(subjects);
    return null;
  }
  const tree = (subjects: EventSubject[]) => (
    <EngineGatewayProvider gateway={gateway}>
      <EngineScopeProvider scope={scope}>
        <Probe subjects={subjects} />
      </EngineScopeProvider>
    </EngineGatewayProvider>
  );

  let renderer: ReturnType<typeof create> | undefined;
  await act(async () => {
    renderer = create(tree([subject("a"), subject("a"), subject("k", "kick")]));
  });
  await act(async () => renderer?.update(tree([subject("a"), subject("b")])));

  expect(asked).toEqual(["a", "b"]);
  expect(latest.get("a")).toEqual({ status: "missing" });
});
