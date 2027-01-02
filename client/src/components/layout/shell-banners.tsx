import { BillingBanner } from "./billing-banner";
import { EngineStartingBanner } from "./engine-starting-banner";
import { EngineUpgradingBanner } from "./engine-upgrading-banner";
import { SetupInstallBanner } from "./setup-install-banner";
import { TwitchReconnectBanner } from "./twitch-reconnect-banner";
import { EngineUsageBanner } from "./usage-banner";

/** Everything the hosted app may need to tell the user, stacked under the header. */
export function ShellBanners() {
  return (
    <>
      <EngineUsageBanner />
      <TwitchReconnectBanner />
      <EngineUpgradingBanner />
      <EngineStartingBanner />
      <BillingBanner />
      <SetupInstallBanner />
    </>
  );
}
