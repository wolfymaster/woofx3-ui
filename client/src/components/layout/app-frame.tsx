import type { ReactNode } from "react";
import { SplashScreen } from "@/components/common/splash-screen";
import { useStageLayout } from "@/hooks/use-stage-layout";
import { BroadcastShell } from "./broadcast-shell";
import { StageShell } from "./stage-shell";

/** The hosted app's frame: arranged by stage of streaming for viewers with the feature flag, by section otherwise. */
export function AppFrame({ children }: { children: ReactNode }) {
  const stages = useStageLayout();
  if (stages === undefined) {
    return <SplashScreen />;
  }
  // stylegate:ignore ANY-VRB-004 reason="both frames exist only while the feature flag rolls out"
  return stages ? <StageShell>{children}</StageShell> : <BroadcastShell>{children}</BroadcastShell>;
}
