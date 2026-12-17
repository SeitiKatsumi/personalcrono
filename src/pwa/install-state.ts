export const INSTALL_DISMISS_KEY = "personal-crono-install-dismissed-until";
export const INSTALL_DISMISS_DAYS = 7;

export type InstallPlatform = "ios" | "android" | "desktop";
export type InstallEnvironment = {
  platform: InstallPlatform;
  inAppBrowser: boolean;
  safari: boolean;
  secureContext: boolean;
};

/** Pure detection helpers are exported so the installation rules can be verified. */
export function detectInstallEnvironment(input: {
  userAgent: string;
  platform?: string;
  maxTouchPoints?: number;
  secureContext: boolean;
}): InstallEnvironment {
  const ua = input.userAgent;
  const ios =
    /iPad|iPhone|iPod/i.test(ua) ||
    ((input.platform === "MacIntel" || /Macintosh/i.test(ua)) &&
      (input.maxTouchPoints || 0) > 1);
  const android = /Android/i.test(ua);
  return {
    platform: ios ? "ios" : android ? "android" : "desktop",
    inAppBrowser:
      /FBAN|FBAV|Instagram|Line\/|MicroMessenger|\bwv\b|TikTok|BytedanceWebview|Snapchat|Telegram/i.test(
        ua,
      ),
    safari:
      ios &&
      /Safari/i.test(ua) &&
      !/CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo|GSA\//i.test(ua),
    secureContext: input.secureContext,
  };
}

export function isStandaloneDisplay(
  standaloneMedia: boolean,
  navigatorStandalone?: boolean,
) {
  return standaloneMedia || navigatorStandalone === true;
}

export function shouldShowInstallInvitation(input: {
  platform: InstallPlatform;
  installed: boolean;
  dismissedUntil: number;
  now: number;
}) {
  return (
    input.platform !== "desktop" &&
    !input.installed &&
    input.dismissedUntil <= input.now
  );
}

export type PromptChoice = {
  outcome: "accepted" | "dismissed";
  platform?: string;
};
export interface DeferredInstallEvent extends Event {
  prompt(): Promise<PromptChoice | void>;
  userChoice?: Promise<PromptChoice>;
}
export type InstallSnapshot = {
  environment: InstallEnvironment;
  installed: boolean;
  canPrompt: boolean;
  pending: boolean;
  dismissedUntil: number;
  feedback: "" | "accepted" | "dismissed" | "error";
};

export function createInstallController(browser: Window) {
  const nav = browser.navigator as Navigator & { standalone?: boolean };
  const media = browser.matchMedia("(display-mode: standalone)");
  let deferred: DeferredInstallEvent | null = null;
  let observedInstallation = false;
  const listeners = new Set<() => void>();
  const readDismissal = () => {
    try {
      const value = Number(browser.localStorage.getItem(INSTALL_DISMISS_KEY));
      return Number.isFinite(value) && value > 0 ? value : 0;
    } catch {
      return 0;
    }
  };
  let snapshot: InstallSnapshot = {
    environment: detectInstallEnvironment({
      userAgent: nav.userAgent,
      platform: nav.platform,
      maxTouchPoints: nav.maxTouchPoints,
      secureContext: browser.isSecureContext,
    }),
    installed: isStandaloneDisplay(media.matches, nav.standalone),
    canPrompt: false,
    pending: false,
    dismissedUntil: readDismissal(),
    feedback: "",
  };
  function update(partial: Partial<InstallSnapshot>) {
    snapshot = { ...snapshot, ...partial };
    listeners.forEach((listener) => listener());
  }
  function dismiss() {
    const until = Date.now() + INSTALL_DISMISS_DAYS * 86400000;
    try {
      browser.localStorage.setItem(INSTALL_DISMISS_KEY, String(until));
    } catch {
      // Private browsing may block storage; dismissal still works this visit.
    }
    update({ dismissedUntil: until });
  }
  function beforeInstall(event: Event) {
    if (typeof (event as DeferredInstallEvent).prompt !== "function") return;
    event.preventDefault();
    deferred = event as DeferredInstallEvent;
    update({ canPrompt: !snapshot.installed, feedback: "" });
  }
  function installed() {
    observedInstallation = true;
    deferred = null;
    update({ installed: true, canPrompt: false, pending: false, feedback: "" });
  }
  function displayChanged() {
    const standalone = isStandaloneDisplay(media.matches, nav.standalone);
    update({ installed: observedInstallation || standalone });
  }
  function storageChanged(event: StorageEvent) {
    if (event.key === INSTALL_DISMISS_KEY) {
      update({ dismissedUntil: readDismissal() });
    }
  }
  browser.addEventListener("beforeinstallprompt", beforeInstall);
  browser.addEventListener("appinstalled", installed);
  browser.addEventListener("storage", storageChanged);
  media.addEventListener?.("change", displayChanged);
  // Older Safari versions expose the previous MediaQueryList listener API.
  if (!media.addEventListener) media.addListener?.(displayChanged);

  return {
    getSnapshot: () => snapshot,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    dismiss,
    async requestInstall(): Promise<
      "accepted" | "dismissed" | "unavailable" | "error"
    > {
      if (!deferred || snapshot.pending || snapshot.installed)
        return "unavailable";
      // A native invitation can be consumed only once, always from a user click.
      const invitation = deferred;
      deferred = null;
      update({ pending: true, canPrompt: false, feedback: "" });
      try {
        const result = await invitation.prompt();
        const choice = result || (await invitation.userChoice);
        if (!choice) {
          update({ feedback: "error" });
          return "error";
        }
        // Accepted means the browser accepted the request. appinstalled or
        // standalone mode is the evidence that installation actually completed.
        if (!observedInstallation) update({ feedback: choice.outcome });
        dismiss();
        return choice.outcome;
      } catch {
        if (!observedInstallation) update({ feedback: "error" });
        return "error";
      } finally {
        update({ pending: false });
      }
    },
    dispose() {
      browser.removeEventListener("beforeinstallprompt", beforeInstall);
      browser.removeEventListener("appinstalled", installed);
      browser.removeEventListener("storage", storageChanged);
      media.removeEventListener?.("change", displayChanged);
      if (!media.removeEventListener) media.removeListener?.(displayChanged);
      listeners.clear();
    },
  };
}

// Register before React renders so an early browser invitation is not lost.
export const installController = createInstallController(window);
