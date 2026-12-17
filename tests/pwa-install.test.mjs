import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";

const source = readFileSync(
  new URL("../src/pwa/install-state.ts", import.meta.url),
  "utf8",
);
const javascript = ts.transpileModule(source, {
  compilerOptions: {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.CommonJS,
  },
}).outputText;

function environment({
  ua = "Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/135.0 Mobile Safari/537.36",
  platform = "Linux armv8l",
  touch = 5,
  standalone = false,
  storageBlocked = false,
} = {}) {
  const browser = new EventTarget();
  const media = new EventTarget();
  const storage = new Map();
  media.matches = standalone;
  browser.navigator = {
    userAgent: ua,
    platform,
    maxTouchPoints: touch,
    standalone,
  };
  browser.isSecureContext = true;
  browser.matchMedia = () => media;
  browser.localStorage = {
    getItem(key) {
      if (storageBlocked) throw new Error("Storage disabled");
      return storage.get(key) ?? null;
    },
    setItem(key, value) {
      if (storageBlocked) throw new Error("Storage disabled");
      storage.set(key, value);
    },
  };
  const exports = {};
  vm.runInNewContext(javascript, {
    exports,
    window: browser,
    Date,
    Event,
    console,
  });
  return {
    browser,
    media,
    storage,
    exports,
    controller: exports.installController,
  };
}

function invitation(browser, prompt) {
  const event = new Event("beforeinstallprompt", { cancelable: true });
  event.prompt = prompt;
  browser.dispatchEvent(event);
  assert.equal(event.defaultPrevented, true);
  return event;
}

test("recognizes iPhone and iPad with desktop user agent without confusing a Mac", () => {
  const { exports } = environment();
  const detect = exports.detectInstallEnvironment;
  assert.equal(
    detect({
      userAgent: "iPhone Version/26.0 Safari/605.1.15",
      secureContext: true,
    }).platform,
    "ios",
  );
  assert.equal(
    detect({
      userAgent: "Macintosh Version/26.0 Safari/605.1.15",
      platform: "MacIntel",
      maxTouchPoints: 5,
      secureContext: true,
    }).platform,
    "ios",
  );
  assert.equal(
    detect({
      userAgent: "Macintosh Version/26.0 Safari/605.1.15",
      platform: "MacIntel",
      maxTouchPoints: 0,
      secureContext: true,
    }).platform,
    "desktop",
  );
  assert.equal(
    detect({
      userAgent: "iPhone CriOS/135 Mobile Safari/604.1",
      secureContext: true,
    }).safari,
    false,
  );
  assert.equal(
    detect({ userAgent: "Android; wv Instagram", secureContext: true })
      .inAppBrowser,
    true,
  );
});

test("native installation is never invoked automatically and each invitation is consumed once", async () => {
  const { browser, controller } = environment();
  let count = 0;
  invitation(browser, async () => {
    count++;
    return { outcome: "accepted" };
  });
  assert.equal(count, 0);
  assert.equal(controller.getSnapshot().canPrompt, true);
  assert.equal(await controller.requestInstall(), "accepted");
  assert.equal(count, 1);
  assert.equal(await controller.requestInstall(), "unavailable");
  assert.equal(
    controller.getSnapshot().installed,
    false,
    "an accepted dialog is not evidence of completed installation",
  );
  browser.dispatchEvent(new Event("appinstalled"));
  assert.equal(controller.getSnapshot().installed, true);
  assert.equal(controller.getSnapshot().canPrompt, false);
});

test("a pending browser request cannot open a second native dialog", async () => {
  const { browser, controller } = environment();
  let resolve;
  invitation(
    browser,
    () =>
      new Promise((done) => {
        resolve = done;
      }),
  );
  const first = controller.requestInstall();
  assert.equal(controller.getSnapshot().pending, true);
  assert.equal(await controller.requestInstall(), "unavailable");
  resolve({ outcome: "dismissed" });
  assert.equal(await first, "dismissed");
  assert.equal(controller.getSnapshot().pending, false);
  assert.equal(controller.getSnapshot().installed, false);
});

test("dismissal is respected for seven days and installed/desktop views hide automatic invitations", () => {
  const { controller, storage, exports } = environment();
  controller.dismiss();
  const until = Number(storage.get(exports.INSTALL_DISMISS_KEY));
  const now = Date.now();
  assert.ok(until > now + 6 * 86400000 && until <= now + 7 * 86400000);
  const show = exports.shouldShowInstallInvitation;
  assert.equal(
    show({ platform: "ios", installed: false, dismissedUntil: until, now }),
    false,
  );
  assert.equal(
    show({
      platform: "ios",
      installed: false,
      dismissedUntil: until,
      now: until + 1,
    }),
    true,
  );
  assert.equal(
    show({ platform: "android", installed: true, dismissedUntil: 0, now }),
    false,
  );
  assert.equal(
    show({ platform: "desktop", installed: false, dismissedUntil: 0, now }),
    false,
  );
});

test("private browsing and browser prompt failures do not break the application", async () => {
  const { browser, controller } = environment({ storageBlocked: true });
  assert.doesNotThrow(() => controller.dismiss());
  invitation(browser, async () => {
    throw new Error("Not allowed");
  });
  assert.equal(await controller.requestInstall(), "error");
  assert.equal(controller.getSnapshot().feedback, "error");
  assert.equal(controller.getSnapshot().pending, false);
  assert.equal(controller.getSnapshot().canPrompt, false);
});

test("home screen launch is detected and event handlers are removed on disposal", () => {
  const { controller, browser } = environment({ standalone: true });
  assert.equal(controller.getSnapshot().installed, true);
  controller.dispose();
  browser.dispatchEvent(new Event("appinstalled"));
  assert.equal(controller.getSnapshot().canPrompt, false);
});
