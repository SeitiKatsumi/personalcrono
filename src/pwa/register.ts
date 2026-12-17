type UpdateState = {
  available: boolean;
  applying: boolean;
  error: string;
};

let worker: ServiceWorker | null = null;
let state: UpdateState = { available: false, applying: false, error: "" };
let reloadRequested = false;
let started = false;
const listeners = new Set<() => void>();

function publish(next: UpdateState) {
  state = next;
  listeners.forEach((listener) => listener());
}

export const getUpdateState = () => state;
export function subscribeToUpdates(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function notifyWaiting(registration: ServiceWorkerRegistration) {
  if (!registration.waiting || !navigator.serviceWorker.controller) return;
  worker = registration.waiting;
  publish({ available: true, applying: false, error: "" });
}

// Reload only after this tab's operator explicitly accepts an update.
export function applyUpdate() {
  if (!worker || state.applying) return;
  reloadRequested = true;
  publish({ available: true, applying: true, error: "" });
  worker.postMessage({ type: "SKIP_WAITING" });
  window.setTimeout(() => {
    if (!reloadRequested) return;
    reloadRequested = false;
    publish({
      available: true,
      applying: false,
      error: "Não foi possível atualizar. Tente novamente.",
    });
  }, 15000);
}

export function registerServiceWorker() {
  if (
    started ||
    !import.meta.env.PROD ||
    !window.isSecureContext ||
    !("serviceWorker" in navigator)
  )
    return;
  started = true;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!reloadRequested) return;
    reloadRequested = false;
    window.location.reload();
  });

  const register = async () => {
    try {
      const registration = await navigator.serviceWorker.register("/sw.js", {
        scope: "/",
        updateViaCache: "none",
      });
      notifyWaiting(registration);
      registration.addEventListener("updatefound", () => {
        const installing = registration.installing;
        installing?.addEventListener("statechange", () => {
          if (installing.state === "installed") notifyWaiting(registration);
        });
      });
      let lastCheck = Date.now();
      document.addEventListener("visibilitychange", () => {
        if (
          document.visibilityState !== "visible" ||
          Date.now() - lastCheck < 60 * 60 * 1000
        )
          return;
        lastCheck = Date.now();
        registration.update().catch(() => {});
      });
      window.addEventListener("online", () =>
        registration.update().catch(() => {}),
      );
    } catch {
      // The online application remains available if storage or workers are disabled.
      console.warn(
        "Não foi possível preparar os arquivos offline neste navegador.",
      );
    }
  };

  if (document.readyState === "complete") void register();
  else window.addEventListener("load", register, { once: true });
}
