// 4worship: abre o app sem conexão e mostra as notificações.
// Nunca guarda a API (/api/) nem outros domínios (o banco): dados com login ficam fora do cache.
const CACHE = '4worship-v1';
const MAX_ENTRIES = 80;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.add('/index.html'))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((name) => name !== CACHE).map((name) => caches.delete(name))))
      .then(() => self.clients.claim()),
  );
});

// O endereço sem arquivo devolve o index.html (rewrite): isso nunca entra no lugar de um arquivo.
const usable = (response) => response.ok && !(response.headers.get('content-type') || '').includes('text/html');

async function store(request, response) {
  const cache = await caches.open(CACHE);
  await cache.put(request, response);
  const keys = (await cache.keys()).filter((key) => new URL(key.url).pathname !== '/index.html');
  await Promise.all(keys.slice(0, Math.max(0, keys.length - MAX_ENTRIES)).map((key) => cache.delete(key)));
}

self.addEventListener('message', (event) => {
  if (event.data?.type !== 'cache') return;
  event.waitUntil(
    Promise.all(
      event.data.urls
        .filter((url) => url.startsWith(`${self.location.origin}/assets/`))
        .map(async (url) => {
          if (await caches.match(url)) return;
          const response = await fetch(url).catch(() => null);
          if (response && usable(response)) await store(url, response);
        }),
    ),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') || request.headers.has('authorization')) return;

  // Página: sempre a versão nova; a guardada só quando não há conexão.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          // Um arquivo aberto direto no navegador não pode virar a página do app.
          const isPage = (response.headers.get('content-type') || '').includes('text/html');
          if (response.ok && isPage) event.waitUntil(store('/index.html', response.clone()));
          return response;
        })
        .catch(async () => (await caches.match('/index.html')) || Response.error()),
    );
    return;
  }

  // Arquivos do build têm o conteúdo no nome: o guardado nunca fica velho.
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.match(request, { ignoreVary: true }).then(
        (cached) =>
          cached ||
          fetch(request).then((response) => {
            if (usable(response)) event.waitUntil(store(request, response.clone()));
            return response;
          }),
      ),
    );
    return;
  }

  // Ícones, manifesto e imagens: rede primeiro.
  if (/^\/(icons\/|favicon\.svg|manifest\.webmanifest|email-logo\.png)/.test(url.pathname)) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (usable(response)) event.waitUntil(store(request, response.clone()));
          return response;
        })
        .catch(async () => (await caches.match(request)) || Response.error()),
    );
  }
});

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data?.json() ?? {};
  } catch {
    // Mensagem inesperada: mostra o aviso genérico.
  }
  event.waitUntil(
    self.registration.showNotification(data.title || '4worship', {
      body: data.body || '',
      icon: '/icons/icon-192.png',
      badge: '/icons/favicon-32.png',
      data: { url: data.url || '/' },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  // Só endereços do próprio app.
  const target = new URL(event.notification.data?.url || '/', self.location.origin);
  const url = target.origin === self.location.origin ? target.href : self.location.origin;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (windows) => {
      const open = windows.find((client) => !new URL(client.url).hash.startsWith('#rsvp='));
      if (!open) return self.clients.openWindow(url);
      await open.focus();
      open.postMessage({ type: 'open', url });
    }),
  );
});
