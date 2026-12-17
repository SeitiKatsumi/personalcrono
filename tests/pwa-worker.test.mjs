import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

function worker() {
  const handlers = new Map();
  const stores = new Map([
    ["personal-crono-public-v1", new Map()],
    ["unrelated-application", new Map()],
  ]);
  let offline = false;
  let skipWaitingCalls = 0;
  const cache = (name) => {
    if (!stores.has(name)) stores.set(name, new Map());
    const data = stores.get(name);
    return {
      async addAll(requests) {
        for (const request of requests)
          data.set(
            new URL(request.url).pathname,
            new Response(`cached:${new URL(request.url).pathname}`),
          );
      },
      async match(path) {
        return data
          .get(typeof path === "string" ? path : new URL(path.url).pathname)
          ?.clone();
      },
      async put(path, response) {
        data.set(path, response);
      },
    };
  };
  const self = {
    location: { origin: "https://crono.example" },
    clients: { async claim() {} },
    addEventListener(type, handler) {
      handlers.set(type, handler);
    },
    skipWaiting() {
      skipWaitingCalls++;
    },
  };
  vm.runInNewContext(
    readFileSync(new URL("../dist/sw.js", import.meta.url), "utf8"),
    {
      self,
      URL,
      Response,
      Set,
      Promise,
      Request: class extends Request {
        constructor(path, options) {
          super(new URL(path, self.location.origin), options);
        }
      },
      caches: {
        async open(name) {
          return cache(name);
        },
        async keys() {
          return [...stores.keys()];
        },
        async delete(name) {
          return stores.delete(name);
        },
      },
      async fetch() {
        if (offline) throw new TypeError("Offline");
        return new Response("network");
      },
    },
  );
  return {
    stores,
    setOffline(value) {
      offline = value;
    },
    getSkipWaitingCalls() {
      return skipWaitingCalls;
    },
    async lifecycle(type) {
      const promises = [];
      handlers.get(type)({
        waitUntil(promise) {
          promises.push(promise);
        },
      });
      await Promise.all(promises);
    },
    message(data) {
      handlers.get("message")({ data });
    },
    async request(path, { mode = "cors", method = "GET" } = {}) {
      let response;
      handlers.get("fetch")({
        request: {
          url: new URL(path, self.location.origin).href,
          mode,
          method,
        },
        respondWith(promise) {
          response = promise;
        },
      });
      return response === undefined ? undefined : await response;
    },
  };
}

test("installation precaches the complete version, including unvisited scripts and fonts", async () => {
  const sw = worker();
  await sw.lifecycle("install");
  const [name, resources] = [...sw.stores].find(([key]) =>
    key.startsWith("personal-crono-shell-"),
  );
  assert.match(name, /[a-f0-9]{20}$/);
  assert.ok(resources.has("/index.html"));
  assert.ok(
    [...resources.keys()].some(
      (path) => path.startsWith("/assets/") && path.endsWith(".js"),
    ),
  );
  assert.ok([...resources.keys()].some((path) => path.startsWith("/fonts/")));
  assert.ok(
    ![...resources.keys()].some(
      (path) => path.startsWith("/api/") || path.startsWith("/docs/"),
    ),
  );
  assert.equal(
    sw.getSkipWaitingCalls(),
    0,
    "an update must wait until the operator accepts it",
  );
  sw.message({ type: "SKIP_WAITING" });
  assert.equal(sw.getSkipWaitingCalls(), 1);
});

test("offline navigation and precached resources work without caching private requests", async () => {
  const sw = worker();
  await sw.lifecycle("install");
  sw.setOffline(true);
  const html = await sw.request("/instalar", { mode: "navigate" });
  assert.equal(await html.text(), "cached:/index.html");
  const script = [...sw.stores.values()]
    .flatMap((entry) => [...entry.keys()])
    .find((path) => path.startsWith("/assets/") && path.endsWith(".js"));
  assert.equal((await sw.request(script)).status, 200);
  for (const path of [
    "/api/auth/me",
    "/api/events",
    "/api/public/events/race/results",
    "/docs/SUPER_ADMIN.md",
  ]) {
    assert.equal(
      await sw.request(path, { mode: "navigate" }),
      undefined,
      `${path} must remain a network request`,
    );
  }
  assert.equal(await sw.request("/api/events", { method: "POST" }), undefined);
  assert.equal(
    await sw.request("https://another-origin.example/image.png"),
    undefined,
  );
});

test("activation removes only previous Crono caches", async () => {
  const sw = worker();
  await sw.lifecycle("install");
  await sw.lifecycle("activate");
  assert.equal(sw.stores.has("personal-crono-public-v1"), false);
  assert.equal(sw.stores.has("unrelated-application"), true);
  assert.equal(
    [...sw.stores.keys()].filter((name) =>
      name.startsWith("personal-crono-shell-"),
    ).length,
    1,
  );
});
