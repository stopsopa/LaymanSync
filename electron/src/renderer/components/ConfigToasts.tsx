import { useEffect } from "react";
import { configManager } from "../tools/ConfigManager";
import { useToaster } from "./popover/ToasterContextProvider.tsx";

/**
 * Shows the errors of saving the config as toasts (SC-10). Renders nothing.
 * Before: a failed write looked like a UI which ignores clicks.
 */
function ConfigToasts() {
  const { show } = useToaster();

  useEffect(() => {
    return configManager.onError((message) => {
      // one toast, updated in place: ten clicks on a read-only config are not ten toasts
      show({ key: "config-error", message, intent: "danger", timeout: 12000 });
    });
  }, [show]);

  return null;
}

export default ConfigToasts;
