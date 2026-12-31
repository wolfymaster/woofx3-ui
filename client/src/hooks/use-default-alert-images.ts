import { defaultAlertImagesBaseUrl } from "@shared/default-seed";
import { useEffect, useState } from "react";
import { useEngineGateway, useEngineScope } from "@/engine/context";
import { useInstalledModules } from "@/engine/hooks/use-modules";
import { useLogger } from "@/lib/logger-context";

/** Where the engine serves the default alert images: undefined while that is worked out, null when it has none. */
export function useDefaultAlertImages(): string | null | undefined {
  const { instanceId } = useEngineScope();
  const getEngineInfo = useEngineGateway().status.useEngineInfoRequest();
  const modules = useInstalledModules();
  const logger = useLogger();
  const [baseUrl, setBaseUrl] = useState<string | null>();

  useEffect(() => {
    if (!instanceId || modules === undefined) {
      return;
    }
    let isGone = false;
    const answer = (url: string | null) => {
      if (!isGone) {
        setBaseUrl(url);
      }
    };
    getEngineInfo()
      .then((info) => {
        const keyed = modules.flatMap(({ moduleKey }) =>
          moduleKey ? [{ moduleKey, moduleId: moduleKey.slice(0, moduleKey.indexOf(":")) }] : []
        );
        answer(info && defaultAlertImagesBaseUrl(info, keyed));
      })
      .catch((error: unknown) => {
        logger.warn("Couldn't find the default alert images", { error });
        answer(null);
      });
    return () => {
      isGone = true;
    };
  }, [instanceId, modules, getEngineInfo, logger]);

  return baseUrl;
}
