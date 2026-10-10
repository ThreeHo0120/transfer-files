'use strict';
// 只提供安装所需的 Service Worker，不缓存文件、消息或旧版页面。
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => {});
