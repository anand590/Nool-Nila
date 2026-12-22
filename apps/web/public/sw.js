// Never cache account, admin, payment, or API responses.
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (
    event.request.method !== "GET" ||
    url.origin !== location.origin ||
    !url.pathname.startsWith("/assets/")
  )
    return;
  event.respondWith(
    (async () => {
      const cache = await caches.open("nn-static-1");
      const hit = await cache.match(event.request);
      if (hit) return hit;
      const response = await fetch(event.request);
      if (
        response.ok &&
        /javascript|text\/css/.test(response.headers.get("content-type") || "")
      )
        await cache.put(event.request, response.clone());
      return response;
    })(),
  );
});
