const CACHE_NAME = 'video-converter-pwa-v1';
const STATIC_CACHE_NAME = 'static-v1';
const RUNTIME_CACHE_NAME = 'runtime-v1';

// Files to cache immediately
const STATIC_FILES = [
  '/',
  '/static/js/bundle.js',
  '/static/css/main.css',
  '/manifest.json',
  'https://unpkg.com/@ffmpeg/core@0.12.6/dist/umd/ffmpeg-core.js',
  'https://unpkg.com/@ffmpeg/core@0.12.6/dist/umd/ffmpeg-core.wasm'
];

// Install event - cache static resources
self.addEventListener('install', (event) => {
  console.log('Service Worker: Install event');
  event.waitUntil(
    caches.open(STATIC_CACHE_NAME)
      .then((cache) => {
        console.log('Service Worker: Caching static files');
        // Cache files one by one to avoid failures
        return Promise.allSettled(
          STATIC_FILES.map(url => 
            cache.add(url).catch(err => {
              console.warn(`Failed to cache ${url}:`, err);
            })
          )
        );
      })
      .then(() => {
        console.log('Service Worker: Static files cached');
        // Force activation
        return self.skipWaiting();
      })
  );
});

// Activate event - clean up old caches
self.addEventListener('activate', (event) => {
  console.log('Service Worker: Activate event');
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.map((cacheName) => {
          if (cacheName !== STATIC_CACHE_NAME && 
              cacheName !== RUNTIME_CACHE_NAME &&
              cacheName !== CACHE_NAME) {
            console.log('Service Worker: Deleting old cache:', cacheName);
            return caches.delete(cacheName);
          }
        })
      );
    }).then(() => {
      console.log('Service Worker: Claiming clients');
      return self.clients.claim();
    })
  );
});

// Fetch event - handle requests
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Skip chrome-extension and other non-http requests
  if (!request.url.startsWith('http')) {
    return;
  }

  // Handle navigation requests (HTML pages)
  if (request.mode === 'navigate') {
    event.respondWith(
      caches.match('/')
        .then((response) => {
          if (response) {
            return response;
          }
          return fetch(request).then((response) => {
            if (response.status === 200) {
              const responseClone = response.clone();
              caches.open(RUNTIME_CACHE_NAME)
                .then(cache => cache.put(request, responseClone));
            }
            return response;
          });
        })
        .catch(() => {
          // Offline fallback
          return caches.match('/');
        })
    );
    return;
  }

  // Handle API requests
  if (url.pathname.startsWith('/api/')) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          // Only cache successful GET requests
          if (request.method === 'GET' && response.status === 200) {
            const responseClone = response.clone();
            caches.open(RUNTIME_CACHE_NAME)
              .then(cache => cache.put(request, responseClone));
          }
          return response;
        })
        .catch(() => {
          // Try to serve from cache for GET requests
          if (request.method === 'GET') {
            return caches.match(request);
          }
          // For other requests, return a network error response
          return new Response(
            JSON.stringify({ error: 'Network unavailable' }),
            {
              status: 503,
              headers: { 'Content-Type': 'application/json' }
            }
          );
        })
    );
    return;
  }

  // Handle static assets
  if (request.destination === 'script' || 
      request.destination === 'style' ||
      request.destination === 'image' ||
      request.url.includes('ffmpeg')) {
    
    event.respondWith(
      caches.match(request)
        .then((response) => {
          if (response) {
            return response;
          }
          
          return fetch(request)
            .then((response) => {
              if (response.status === 200) {
                const responseClone = response.clone();
                const cacheName = request.url.includes('ffmpeg') ? 
                  STATIC_CACHE_NAME : RUNTIME_CACHE_NAME;
                
                caches.open(cacheName)
                  .then(cache => cache.put(request, responseClone));
              }
              return response;
            })
            .catch(() => {
              // Return a fallback for images
              if (request.destination === 'image') {
                return new Response(
                  `<svg width="200" height="200" xmlns="http://www.w3.org/2000/svg">
                    <rect width="200" height="200" fill="#1a1a1a"/>
                    <text x="100" y="100" text-anchor="middle" fill="#666" font-size="14">
                      Image unavailable
                    </text>
                  </svg>`,
                  { headers: { 'Content-Type': 'image/svg+xml' } }
                );
              }
              throw new Error('Network request failed');
            });
        })
    );
    return;
  }

  // For all other requests, try network first, then cache
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.status === 200 && request.method === 'GET') {
          const responseClone = response.clone();
          caches.open(RUNTIME_CACHE_NAME)
            .then(cache => cache.put(request, responseClone));
        }
        return response;
      })
      .catch(() => {
        return caches.match(request);
      })
  );
});

// Handle background sync for video conversion
self.addEventListener('sync', (event) => {
  console.log('Service Worker: Background sync event', event.tag);
  
  if (event.tag === 'video-conversion') {
    event.waitUntil(processVideoQueue());
  }
});

// Handle push notifications (for conversion completion)
self.addEventListener('push', (event) => {
  console.log('Service Worker: Push notification received');
  
  const options = {
    body: event.data ? event.data.text() : 'Video conversion completed!',
    icon: '/manifest.json.icons[0].src',
    badge: '/manifest.json.icons[0].src',
    vibrate: [200, 100, 200],
    data: {
      dateOfArrival: Date.now(),
      primaryKey: '1'
    },
    actions: [
      {
        action: 'download',
        title: 'Download',
        icon: '/icons/download.png'
      },
      {
        action: 'close',
        title: 'Close',
        icon: '/icons/close.png'
      }
    ]
  };

  event.waitUntil(
    self.registration.showNotification('Video Converter PWA', options)
  );
});

// Handle notification clicks
self.addEventListener('notificationclick', (event) => {
  console.log('Service Worker: Notification click received');
  
  event.notification.close();

  if (event.action === 'download') {
    // Open the app and navigate to downloads
    event.waitUntil(
      clients.openWindow('/?action=download')
    );
  } else if (event.action === 'close') {
    // Just close the notification
    return;
  } else {
    // Default action - open the app
    event.waitUntil(
      clients.openWindow('/')
    );
  }
});

// Background video processing queue (mock implementation)
async function processVideoQueue() {
  try {
    // In a real implementation, this would:
    // 1. Check for queued video conversion jobs
    // 2. Process them using FFmpeg
    // 3. Store results in IndexedDB
    // 4. Send push notification when complete
    
    console.log('Service Worker: Processing video queue...');
    
    // Mock processing
    await new Promise(resolve => setTimeout(resolve, 1000));
    
    // Show completion notification
    self.registration.showNotification('Video Converter PWA', {
      body: 'Background video conversion completed!',
      icon: '/icons/icon-192.png',
      tag: 'conversion-complete'
    });
    
  } catch (error) {
    console.error('Service Worker: Video queue processing failed:', error);
  }
}

// Handle messages from the main thread
self.addEventListener('message', (event) => {
  console.log('Service Worker: Message received:', event.data);
  
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
  
  if (event.data && event.data.type === 'CACHE_URLS') {
    const urls = event.data.urls;
    caches.open(RUNTIME_CACHE_NAME)
      .then(cache => {
        return Promise.allSettled(
          urls.map(url => cache.add(url).catch(console.warn))
        );
      })
      .then(() => {
        event.ports[0].postMessage({ success: true });
      });
  }
});

console.log('Service Worker: Registered successfully');