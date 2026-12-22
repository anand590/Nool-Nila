// Only retry immutable build assets. Never replay API requests or form submissions.
function valid(response, type) {
  return response?.status === 200 && type.test(response.headers.get("content-type") || "");
}

async function loadAsset(event, type) {
  const request = event.request;
  let cache;
  try {
    cache = await caches.open("nn-static-1");
    const hit = await cache.match(request);
    if (valid(hit, type)) return hit;
  } catch {
    // Storage may be blocked or full. Continue with the network.
  }

  let response;
  try {
    response = await fetch(request);
  } catch {
    // Retry once below, also bypassing stale HTML returned by SPA routing.
  }
  if (!valid(response, type)) {
    response = await fetch(request, { cache: "reload" });
  }
  if (cache && valid(response, type)) {
    const copy = response.clone();
    event.waitUntil(Promise.resolve().then(() => cache.put(request, copy)).catch(() => {}));
  }
  return response;
}

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== location.origin ||
      !url.pathname.startsWith("/assets/")) return;
  if (url.pathname.endsWith(".js")) event.respondWith(loadAsset(event, /javascript/i));
  if (url.pathname.endsWith(".css")) event.respondWith(loadAsset(event, /text\/css/i));
});
