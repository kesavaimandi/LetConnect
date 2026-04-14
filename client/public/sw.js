self.addEventListener('push', e => {
  const data = e.data.json();
  console.log('Push notification received', data);
  
  self.registration.showNotification(data.title, {
    body: data.body,
    icon: '/vite.svg', // Assuming vite icon exists
    data: {
      url: data.url // e.g. /room/abc1234
    }
  });
});

// Automatically open the tab when clicking the Chrome notification
self.addEventListener('notificationclick', e => {
  e.notification.close();
  
  const urlToOpen = e.notification.data.url;
  
  e.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then(windowClients => {
      // Check if there is already a window/tab open with the target URL
      for (let i = 0; i < windowClients.length; i++) {
        const client = windowClients[i];
        if (client.url.includes(urlToOpen) && 'focus' in client) {
          return client.focus();
        }
      }
      // If none, open a new tab
      if (clients.openWindow) {
        return clients.openWindow(urlToOpen);
      }
    })
  );
});
