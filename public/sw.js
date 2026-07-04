self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: "Yeni sipariş", body: "Sipariş panelini kontrol edin." };
  }
  const title = data.title || "Bi Urla";
  const options = {
    body: data.body || "Yeni sipariş alındı.",
    icon: "/assets/logo-bi-urla-DBK8QfSV.png",
    badge: "/assets/logo-bi-urla-DBK8QfSV.png",
    data: { url: data.url || "/admin?focus=orders" }
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = event.notification.data?.url || "/admin?focus=orders";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      const existing = clients.find((client) => "focus" in client && client.url.includes("/admin"));
      if (existing) {
        existing.postMessage({ type: "focus-orders" });
        return existing.focus();
      }
      return self.clients.openWindow(url);
    })
  );
});
