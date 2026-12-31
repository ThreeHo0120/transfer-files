import { html, language, localizePage, t } from './i18n.js';
const $ = selector => document.querySelector(selector);
const icons = {
  transfer: '<path d="M4 8h14m-4-4 4 4-4 4M20 16H6m4-4-4 4 4 4"/>',
  folder: '<path d="M3 7a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  note: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/>',
  settings: '<path d="M4 6h16M4 12h16M4 18h16"/><circle cx="9" cy="6" r="2" fill="currentColor"/><circle cx="15" cy="12" r="2" fill="currentColor"/><circle cx="9" cy="18" r="2" fill="currentColor"/>',
  trash: '<path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  download: '<path d="M12 3v12m-5-5 5 5 5-5M5 16v5h14v-5"/>',
  upload: '<path d="M12 16V3m-5 5 5-5 5 5M4 15v6h16v-6"/>',
  refresh: '<path d="M20 7v5h-5M4 17v-5h5"/><path d="M6 6a8 8 0 0 1 13 3M18 18a8 8 0 0 1-13-3"/>',
  search: '<circle cx="10" cy="10" r="6"/><path d="m15 15 5 5"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h1M3 12h1M3 18h1"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8" cy="8" r="1.5"/><path d="m3 17 5-5 4 4 4-7 5 8"/>',
  file: '<path d="M5 3h9l5 5v13H5zM14 3v5h5M8 13h8M8 17h6"/>',
  copy: '<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M16 8V3H3v13h5"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2m-3-9-1.5 1.5M7 17l-1.5 1.5M3 3l1.5 1.5M17 17l1.5 1.5"/>',
  moon: '<path d="M20 14A9 9 0 0 1 10 3a9 9 0 1 0 10 11z"/>',
  left: '<path d="m15 5-7 7 7 7"/>', right: '<path d="m9 5 7 7-7 7"/>',
  edit: '<path d="m15 4 5 5M4 20l4-1 13-13-5-5L3 14z"/>',
  move: '<path d="M4 6h9M4 12h16m-5-5 5 5-5 5M4 18h9"/>',
  restore: '<path d="M4 4v6h6M4 10a8 8 0 1 1 0 6M12 8v5l3 2"/>',
  shield: '<path d="M12 3 4 6v6c0 5 8 9 8 9s8-4 8-9V6z"/><path d="m8 12 3 3 5-6"/>',
  error: '<circle cx="12" cy="12" r="9"/><path d="M12 7v6M12 17v.1"/>'
};
const icon = name => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name] || icons.file}</svg>`;
const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const admin = location.pathname.startsWith('/admin');
const appMode = new URLSearchParams(location.search).get('app') === '1';
const pages = admin ? [{ id: 'files', name: t('文件管理'), icon: 'folder', en: 'WORKSPACE', description: t('整理、归档，让每份文件各就其位。') }, { id: 'recycle', name: t('回收站'), icon: 'trash', en: 'RECYCLE BIN', description: t('删除之后，留一点反悔的余地。') }, { id: 'settings', name: t('网盘设置'), icon: 'settings', en: 'PREFERENCES', description: t('文件放在哪里，保留多久，由你决定。') }] :
  [{ id: 'temp', name: t('临时中转'), icon: 'transfer', en: 'TRANSFER', description: t('随手传过来，取走就好。') }, { id: 'files', name: t('文件空间'), icon: 'folder', en: 'WORKSPACE', description: t('值得留着的，放在这里。') }, { id: 'messages', name: t('文本便签'), icon: 'note', en: 'QUICK NOTES', description: t('一段文字，一个链接，换个设备接着用。') }];
function remembered(key, fallback) { try { return localStorage.getItem(key) || fallback; } catch { return fallback; } }
function remember(key, value) { try { localStorage.setItem(key, value); } catch { /* 隐私模式不影响操作。 */ } }
const state = { page: pages.find(page => page.id === location.hash.slice(1))?.id || pages[0].id, path: '', items: [], selected: new Set(), view: remembered('landisk-view', 'grid'), search: '', type: 'all', signature: '', request: 0, serverOffset: 0, status: null, viewerId: null, uploads: [], uploading: false };
document.documentElement.dataset.theme = remembered('landisk-theme', 'dark');
if (appMode) document.body.classList.add('app-mode');
window.addEventListener('error', event => { if (appMode && event.message) { $('#js-error').textContent = html`页面错误：${event.message}`; $('#js-error').hidden = false; } });
window.addEventListener('unhandledrejection', event => { if (appMode) { $('#js-error').textContent = html`页面错误：${event.reason?.message || event.reason}`; $('#js-error').hidden = false; } });
async function api(url, method = 'GET', body) {
  const response = await fetch(url, { method, headers: { 'X-Landisk': '1', ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || html`请求失败（${response.status}）`);
  return data;
}
function toast(message, error = false) {
  const element = document.createElement('div'); element.className = 'toast' + (error ? ' error' : ''); element.innerHTML = icon(error ? 'error' : 'check') + `<span>${escape(message)}</span>`;
  $('#toasts').append(element); setTimeout(() => element.remove(), error ? 6500 : 3500);
}
function bytes(value) { if (!value) return '0 B'; const unit = ['B', 'KB', 'MB', 'GB', 'TB'], i = Math.min(Math.floor(Math.log(value) / Math.log(1024)), 4); return (value / 1024 ** i).toFixed(i > 1 ? 1 : 0) + ' ' + unit[i]; }
function date(value, time = false) { return new Date(value).toLocaleString(language, time ? { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' } : { year: 'numeric', month: '2-digit', day: '2-digit' }); }
function remaining(value) { const minutes = Math.ceil((value - Date.now() - state.serverOffset) / 60000); return minutes > 0 ? html`${minutes} 分钟后过期` : t('即将清理'); }
function itemId(item) { return state.page === 'temp' ? item.id : item.path; }
function downloadUrl(item) { return state.page === 'temp' ? `/api/temp/download/${encodeURIComponent(item.id)}` : `/api/download?path=${encodeURIComponent(item.path)}`; }
function thumbUrl(item) { return state.page === 'temp' ? `/api/temp/thumb/${encodeURIComponent(item.id)}` : `/api/thumb?path=${encodeURIComponent(item.path)}&v=${item.modifiedAt}-${item.size}`; }
function previewUrl(item) { return state.page === 'temp' ? `/api/temp/preview/${encodeURIComponent(item.id)}` : `/api/preview?path=${encodeURIComponent(item.path)}&v=${item.modifiedAt}-${item.size}`; }
function button(action, name, image, className = '') { return `<button class="button ${className}" data-action="${action}">${icon(image)}${name}</button>`; }
function setupIcons() {
  for (const [id, name] of Object.entries({ refresh: 'refresh', 'copy-address': 'copy', 'search-icon': 'search', 'view-grid': 'grid', 'view-list': 'list', fab: 'plus', 'close-queue': 'close', 'cancel-selection': 'close', 'dialog-close': 'close', 'viewer-close': 'close', 'viewer-download': 'download', 'viewer-prev': 'left', 'viewer-next': 'right', 'drop-icon': 'upload' })) $('#' + id).innerHTML = icon(name);
  $('#theme-toggle').innerHTML = icon(document.documentElement.dataset.theme === 'dark' ? 'sun' : 'moon');
  $('#pick-photos').innerHTML = icon('image') + t('相册 · 图片与视频'); $('#pick-files').innerHTML = icon('file') + t('文件 · 任意格式');
  $('#nav-caption').textContent = admin ? t('管理工作区') : t('我的局域网');
  if (admin) { $('#admin-link').href = '/'; $('#admin-link').innerHTML = html`返回网盘 <span>↗</span>`; }
  if (new URLSearchParams(location.search).get('desktop') === '1') {
    document.body.classList.add('desktop-mode');
    for (const link of document.querySelectorAll('.brand, #admin-link')) {
      const url = new URL(link.href);
      url.searchParams.set('desktop', '1');
      link.href = url.href;
    }
  }
}
function navigation() {
  const navigationMarkup = pages.map(page => `<button class="nav-item ${state.page === page.id ? 'active' : ''}" data-page="${page.id}">${icon(page.icon)}<span>${page.name}</span>${page.id === 'temp' ? html`<small>临时</small>` : ''}</button>`).join('');
  $('#navigation').innerHTML = navigationMarkup;
  $('#mobile-nav').innerHTML = pages.map(page => `<button class="${state.page === page.id ? 'active' : ''}" data-page="${page.id}">${icon(page.icon)}${page.name}</button>`).join('');
}
async function navigate(page, path = '') {
  if (!pages.some(item => item.id === page)) return;
  closeViewer(); state.page = page; state.path = path; state.items = []; state.selected.clear(); state.signature = ''; state.search = ''; state.type = 'all';
  $('#search').value = ''; $('#type-filter').value = 'all'; $('#upload-menu').hidden = true;
  history.replaceState(null, '', location.pathname + location.search + '#' + page);
  heading(); $('#content').innerHTML = html`<div class="loading">正在读取…</div>`; updateSelection();
  try { await refresh(); } catch (error) { renderError(error); }
}
function heading() {
  const page = pages.find(page => page.id === state.page); navigation();
  $('#topbar-title').textContent = page.name; $('#eyebrow').textContent = page.en; $('#page-title').textContent = page.name;
  $('#page-description').textContent = state.page === 'temp' ? html`随手传过来，${state.status?.tempMinutes || 60} 分钟后自动清理。` : page.description;
  const isFiles = ['temp', 'files'].includes(state.page);
  $('#toolbar').hidden = !isFiles; $('#fab').hidden = !isFiles; $('#breadcrumbs').hidden = state.page !== 'files';
  $('#heading-actions').innerHTML = state.page === 'temp' ? button('clear-temp', t('清空'), 'trash') + `<span data-native-upload>${button('upload', t('上传文件'), 'plus', 'primary')}</span>` : state.page === 'files' ? (admin ? button('mkdir', t('新建文件夹'), 'folder') : '') + `<span data-native-upload>${button('upload', t('上传文件'), 'plus', 'primary')}</span>` : state.page === 'recycle' ? button('clear-recycle', t('清空回收站'), 'trash') : '';
  $('#view-grid').classList.toggle('active', state.view === 'grid'); $('#view-list').classList.toggle('active', state.view === 'list');
  $('#footer-note').textContent = state.page === 'messages' ? t('便签保留 1 小时') : state.page === 'temp' ? t('到期直接删除，不进入回收站') : t('方寸 · LAN DISK');
  breadcrumbs();
}
function breadcrumbs() {
  if (state.page !== 'files') return;
  const parts = state.path.split('/').filter(Boolean);
  $('#breadcrumbs').innerHTML = `<button data-directory="">${admin ? t('工作区') : t('文件空间')}</button>` + parts.map((part, i) => icon('right') + `<button data-directory="${escape(parts.slice(0, i + 1).join('/'))}">${escape(part)}</button>`).join('');
}
function renderError(error) {
  $('#content').innerHTML = html`<div class="empty"><span class="empty-icon">${icon('error')}</span><h2>暂时无法读取</h2><p>${escape(error.message)}</p>${button('refresh', t('重新读取'), 'refresh')}</div>`;
}
async function refresh(force = false) {
  const request = ++state.request, page = state.page, directory = state.path;
  const endpoint = page === 'temp' ? '/api/temp/list' : page === 'files' ? `/api/${admin ? 'admin/browse' : 'list'}?path=${encodeURIComponent(directory)}` : page === 'messages' ? '/api/messages' : page === 'recycle' ? '/api/admin/recycle' : '/api/admin/config';
  const result = await api(endpoint);
  if (request !== state.request || page !== state.page || directory !== state.path) return;
  if (result.serverTime) state.serverOffset = result.serverTime - Date.now();
  if (page === 'settings') { renderSettings(result); return; }
  const signature = JSON.stringify(result.items);
  if (!force && signature === state.signature) { updateTimers(); return; }
  state.signature = signature; state.items = result.items;
  for (const id of state.selected) if (!state.items.some(item => itemId(item) === id)) state.selected.delete(id);
  if (page === 'messages') renderNotes(); else if (page === 'recycle') renderRecycle(); else renderFiles();
  if ($('#viewer').open && !state.items.some(item => itemId(item) === state.viewerId)) closeViewer();
  updateSelection();
}
function filteredItems() { return state.items.filter(item => (!state.search || item.name.toLowerCase().includes(state.search)) && (state.type === 'all' || state.type === item.media)); }
function empty(iconName, title, description, action = '') { return `<div class="empty"><span class="empty-icon">${icon(iconName)}</span><h2>${title}</h2><p>${description}</p>${action}</div>`; }
function renderFiles() {
  const items = filteredItems(); $('#item-count').textContent = html`${state.items.length} 项`;
  if (!items.length) {
    $('#content').innerHTML = state.items.length ? empty('search', t('没有匹配的文件'), t('换个关键词，或调整文件类型试试。')) : empty(state.page === 'temp' ? 'transfer' : 'folder', state.page === 'temp' ? t('这里还没有文件') : t('这个文件夹是空的'), state.page === 'temp' ? t('把图片、视频或文件放过来，<br>同一 Wi-Fi 下的设备都能取走。') : t('上传一些文件，留在自己的设备上。'), html`<span data-native-upload>${button('upload', t('上传第一个文件'), 'plus', 'primary')}</span><span class="empty-hint">也可以把文件拖到这里</span>`);
    return;
  }
  const groups = new Map();
  for (const item of items) {
    let label = state.page === 'temp' ? t('最近上传') : item.directory ? t('文件夹') : groupDate(item.modifiedAt);
    if (!groups.has(label)) groups.set(label, []); groups.get(label).push(item);
  }
  $('#content').innerHTML = [...groups].map(([label, entries]) => `<div class="group-heading">${label}<small>${entries.length}</small></div><div class="${state.view === 'list' ? 'file-list' : 'file-grid'}">${entries.map(fileCard).join('')}</div>`).join('');
  $('#content').querySelectorAll('img[data-thumb]').forEach(image => image.addEventListener('error', () => { image.remove(); }, { once: true }));
  loadDurations(); updateTimers();
}
function groupDate(value) {
  const now = new Date(Date.now() + state.serverOffset), today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime(), target = new Date(value), day = new Date(target.getFullYear(), target.getMonth(), target.getDate()).getTime();
  return day === today ? t('今天') : day === today - 86400000 ? t('昨天') : date(value);
}
function fileCard(item) {
  const id = itemId(item), selected = state.selected.has(id), extension = item.name.split('.').length > 1 ? item.name.split('.').pop().toUpperCase().slice(0, 6) : 'FILE';
  const selection = html`<button class="select-checkbox" data-select="${escape(id)}" title="选择文件" aria-label="选择 ${escape(item.name)}" aria-pressed="${selected}">${selected ? icon('check') : ''}</button>`;
  const actions = html`<div class="file-actions"><a class="icon-button" href="${escape(downloadUrl(item))}" title="${item.directory ? t('下载文件夹 ZIP') : t('下载')}" aria-label="下载 ${escape(item.name)}">${icon('download')}</a>` + (admin && state.page === 'files' ? html`<button class="icon-button" data-file-action="rename" data-id="${escape(id)}" title="重命名" aria-label="重命名">${icon('edit')}</button><button class="icon-button admin-secondary" data-file-action="move" data-id="${escape(id)}" title="移动" aria-label="移动">${icon('move')}</button><button class="icon-button admin-secondary" data-file-action="copy" data-id="${escape(id)}" title="复制" aria-label="复制">${icon('copy')}</button>` : '') + (admin || state.page === 'temp' ? html`<button class="icon-button delete-action" data-file-action="delete" data-id="${escape(id)}" title="删除" aria-label="删除 ${escape(item.name)}">${icon('trash')}</button>` : '') + '</div>';
  const thumb = ['image', 'video'].includes(item.media) ? `<img data-thumb src="${escape(thumbUrl(item))}" loading="lazy" alt="">` : '';
  const expiry = state.page === 'temp' ? `<span class="expiry" data-expires="${item.expiresAt}">${remaining(item.expiresAt)}</span>` : '';
  if (state.view === 'list') return `<article class="list-row ${selected ? 'selected' : ''}" data-row="${escape(id)}">${selection}<div class="list-icon">${thumb || icon(item.directory ? 'folder' : 'file')}</div><div class="list-name"><button class="file-name" data-open="${escape(id)}" title="${escape(item.name)}">${escape(item.name)}</button>${expiry ? `<small>${expiry}</small>` : ''}</div><span class="list-size">${item.directory ? t('文件夹') : bytes(item.size)}</span><span class="list-date">${date(item.modifiedAt || item.createdAt, true)}</span>${actions}</article>`;
  return `<article class="file-card ${selected ? 'selected' : ''}" data-row="${escape(id)}">${selection}<div class="file-visual ${item.directory ? 'folder' : ''}" data-open="${escape(id)}" data-media="${item.media}" role="button" tabindex="0" aria-label="${item.directory ? t('打开') : t('预览或下载')} ${escape(item.name)}"><div class="file-symbol">${item.directory ? icon('folder') : `<span>${escape(extension)}</span>`}</div>${thumb}${item.media === 'video' ? html`<span class="duration" data-duration="${escape(id)}">视频</span>` : ''}</div><div class="file-info"><button class="file-name" data-open="${escape(id)}" title="${escape(item.name)}">${escape(item.name)}</button><div class="file-meta"><span>${item.directory ? t('文件夹') : bytes(item.size)}</span>${expiry ? '<span class="separator">·</span>' + expiry : `<span class="separator">·</span><span>${new Date(item.modifiedAt).toLocaleTimeString(language, { hour: '2-digit', minute: '2-digit' })}</span>`}</div></div>${actions}</article>`;
}
const durationCache = new Map();
async function loadDurations() {
  const page = state.page;
  for (const item of state.items.filter(item => item.media === 'video').slice(0, 100)) {
    const id = itemId(item), key = `${page}:${id}:${item.modifiedAt || item.createdAt}:${item.size}`;
    try {
      if (!durationCache.has(key)) durationCache.set(key, api(page === 'temp' ? `/api/temp/media-info/${encodeURIComponent(id)}` : `/api/media-info?path=${encodeURIComponent(id)}`));
      const { duration } = await durationCache.get(key);
      if (page !== state.page) return;
      for (const element of document.querySelectorAll('[data-duration]')) if (element.dataset.duration === id && duration) element.textContent = `${Math.floor(duration / 60)}:${String(Math.floor(duration % 60)).padStart(2, '0')}`;
    } catch { /* 时长缺失不影响下载与预览。 */ }
  }
}
function updateTimers() { document.querySelectorAll('[data-expires]').forEach(element => { element.textContent = remaining(Number(element.dataset.expires)); }); }
function updateSelection() {
  document.body.classList.toggle('selecting', state.selected.size > 0); $('#selection-bar').hidden = !state.selected.size; $('#selection-count').textContent = html`已选 ${state.selected.size} 项`;
  for (const row of document.querySelectorAll('[data-row]')) { const selected = state.selected.has(row.dataset.row); row.classList.toggle('selected', selected); const checkbox = row.querySelector('[data-select]'); checkbox.innerHTML = selected ? icon('check') : ''; checkbox.setAttribute('aria-pressed', String(selected)); }
}
async function copy(text) {
  if (navigator.clipboard && window.isSecureContext) await navigator.clipboard.writeText(text);
  else { const area = document.createElement('textarea'); area.value = text; area.style.position = 'fixed'; area.style.opacity = '0'; document.body.append(area); area.select(); const success = document.execCommand('copy'); area.remove(); if (!success) throw new Error(t('浏览器未允许复制，请手动选择文本复制。')); }
}
function renderNotes() {
  if (!$('#note-list')) $('#content').innerHTML = html`<div class="notes-layout"><form class="note-compose" id="note-form"><h2>留一张便签</h2><textarea id="note-text" maxlength="10000" placeholder="粘贴文字、链接，或写点什么…" aria-label="便签内容" required></textarea><div class="compose-footer"><small>1 小时后自动删除</small><button class="button primary" type="submit">${icon('plus')}发送</button></div></form><div class="note-list" id="note-list"></div></div>`;
  $('#note-list').innerHTML = state.items.length ? [...state.items].reverse().map(item => html`<article class="note-card"><p>${escape(item.text)}</p><footer><small data-expires="${item.expiresAt}">${remaining(item.expiresAt)}</small><div><button class="text-button" data-note-action="copy" data-id="${item.id}">复制</button><button class="text-button" data-note-action="copy-delete" data-id="${item.id}">复制并删除</button><button class="icon-button" data-note-action="delete" data-id="${item.id}" title="删除" aria-label="删除便签">${icon('close')}</button></div></footer></article>`).join('') : empty('note', t('还没有便签'), t('在左侧写一段文字，<br>其他设备打开这里就能看到。'));
}
function renderRecycle() {
  $('#content').innerHTML = state.items.length ? `<div class="recycle-table">${state.items.map(item => html`<article class="recycle-row"><div><strong>${escape(item.name)}</strong><small>${escape(item.originalPath)}</small></div><time>${date(item.deletedAt, true)}</time><div class="file-actions"><button class="icon-button" data-recycle-action="restore" data-id="${item.id}" title="恢复" aria-label="恢复 ${escape(item.name)}">${icon('restore')}</button><button class="icon-button delete-action" data-recycle-action="purge" data-id="${item.id}" title="永久删除" aria-label="永久删除 ${escape(item.name)}">${icon('trash')}</button></div></article>`).join('')}</div>` : empty('trash', t('回收站是空的'), t('永久区删除的文件会先放在这里，<br>临时区文件不会进入回收站。'));
}
function renderSettings(config) {
  $('#content').innerHTML = html`<div class="settings-layout"><form class="settings-panel" id="settings-form"><h2>存储与保留时间</h2><p>修改后立即生效，端口需要重启服务。</p><div class="form-field"><label for="workspace">工作区路径</label><input id="workspace" name="workspace" value="${escape(config.workspace)}" required><small>支持本地目录及 UNC 路径，例如 \\NAS\共享文件。目录须已存在且可读写。</small></div><div class="field-pair"><div class="form-field"><label for="tempMinutes">临时文件保留 / 分钟</label><input id="tempMinutes" name="tempMinutes" type="number" min="1" max="525600" value="${config.tempMinutes}" required></div><div class="form-field"><label for="uploadLimitMB">单文件上传上限 / MB</label><input id="uploadLimitMB" name="uploadLimitMB" type="number" min="0" max="2097152" value="${config.uploadLimitMB}" required><small>0 表示不限大小。</small></div></div><div class="field-pair"><div class="form-field"><label for="recycleDays">回收站保留 / 天</label><input id="recycleDays" name="recycleDays" type="number" min="0" max="36500" value="${config.recycleDays}" required><small>0 表示不自动清理。</small></div><div class="form-field"><label for="port">服务端口</label><input id="port" name="port" type="number" min="1024" max="65535" value="${config.port}" required><small>修改后需重启；手机地址也要相应更新。</small></div></div><button type="submit" class="button primary">保存设置</button></form><aside class="settings-aside">${icon('shield')}<strong>只在可信的局域网使用</strong>同一网络中可访问此服务的设备都能读取文件和管理网盘。<hr><strong>更换工作区</strong>只切换访问目录，不搬迁旧文件。旧目录的回收站仍留在原处。<hr><strong>临时文件</strong>保留时间从上传完成开始计算。修改设置只影响之后上传的文件。</aside></div>`;
}
let dialogResolve;
function dialog({ title, description, value, placeholder = '', confirm = t('确定'), danger = false }) {
  $('#dialog-title').textContent = title; $('#dialog-description').textContent = description; $('#dialog-error').textContent = '';
  $('#dialog-fields').innerHTML = value !== undefined ? `<input id="dialog-input" value="${escape(value)}" placeholder="${escape(placeholder)}" aria-label="${escape(title)}" required>` : '';
  $('#dialog-submit').textContent = confirm; $('#dialog-submit').className = 'button ' + (danger ? 'danger' : 'primary');
  $('#action-dialog').showModal(); setTimeout(() => ($('#dialog-input') || $('#dialog-cancel')).focus(), 0);
  return new Promise(resolve => { dialogResolve = resolve; });
}
function closeDialog(value = null) { $('#action-dialog').close(); dialogResolve?.(value); dialogResolve = null; }
$('#dialog-form').addEventListener('submit', event => { event.preventDefault(); closeDialog($('#dialog-input') ? $('#dialog-input').value.trim() : true); });
$('#dialog-cancel').onclick = $('#dialog-close').onclick = () => closeDialog();
$('#action-dialog').addEventListener('cancel', event => { event.preventDefault(); closeDialog(); });
function openItem(id) {
  const item = state.items.find(item => itemId(item) === id); if (!item) return;
  if (item.directory) { navigate('files', item.path); return; }
  if (['image', 'video'].includes(item.media)) { state.viewerId = id; showViewer(); $('#viewer').showModal(); }
  else location.href = downloadUrl(item);
}
function viewerItems() { return filteredItems().filter(item => ['image', 'video'].includes(item.media)); }
function showViewer() {
  const items = viewerItems(), index = items.findIndex(item => itemId(item) === state.viewerId), item = items[index]; if (!item) return closeViewer();
  const video = $('#viewer-body video'); if (video) video.pause();
  $('#viewer-title').textContent = item.name; $('#viewer-download').href = downloadUrl(item);
  $('#viewer-body').innerHTML = item.media === 'image' ? `<img src="${escape(previewUrl(item))}" alt="${escape(item.name)}">` : `<video src="${escape(previewUrl(item))}" controls playsinline preload="metadata"></video>`;
  $('#viewer-counter').textContent = `${index + 1} / ${items.length}`; $('#viewer-prev').disabled = items.length <= 1; $('#viewer-next').disabled = items.length <= 1;
}
function nextViewer(direction) { const items = viewerItems(), index = items.findIndex(item => itemId(item) === state.viewerId); if (!items.length) return closeViewer(); state.viewerId = itemId(items[(index + direction + items.length) % items.length]); showViewer(); }
function closeViewer() { if (!$('#viewer').open) return false; $('#viewer-body video')?.pause(); $('#viewer').close(); $('#viewer-body').innerHTML = ''; state.viewerId = null; return true; }
$('#viewer-close').onclick = closeViewer; $('#viewer-prev').onclick = () => nextViewer(-1); $('#viewer-next').onclick = () => nextViewer(1);
$('#viewer').addEventListener('cancel', event => { event.preventDefault(); closeViewer(); });
async function fileAction(action, id) {
  const item = state.items.find(item => itemId(item) === id); if (!item) return;
  if (action === 'delete') {
    if (!await dialog({ title: t('删除这项文件？'), description: state.page === 'temp' ? html`“${item.name}”将直接删除，无法恢复。` : html`“${item.name}”将移入回收站。`, confirm: t('删除'), danger: true })) return;
    await api(state.page === 'temp' ? `/api/temp/${encodeURIComponent(id)}` : '/api/admin/fs', 'DELETE', state.page === 'files' ? { path: id } : undefined);
  } else if (action === 'rename') {
    const name = await dialog({ title: t('重命名'), description: t('输入新的文件或文件夹名称。'), value: item.name, confirm: t('保存名称') }); if (!name) return;
    await api('/api/admin/rename', 'POST', { path: id, name });
  } else {
    const destination = await dialog({ title: action === 'move' ? t('移动到') : t('复制到'), description: t('输入工作区内的相对目录。填 / 表示根目录；目标目录须已存在。'), value: state.path || '/', placeholder: t('例如：照片/旅行'), confirm: action === 'move' ? t('移动') : t('复制') }); if (destination === null) return;
    await api(`/api/admin/${action}`, 'POST', { path: id, destination: destination === '/' ? '' : destination });
  }
  toast(t('操作完成')); await refresh(true);
}
function uploadMenu() { $('#upload-menu').hidden = !$('#upload-menu').hidden; }
$('#fab').onclick = uploadMenu;
$('#pick-files').onclick = () => { $('#upload-menu').hidden = true; $('#file-input').click(); };
$('#pick-photos').onclick = () => { $('#upload-menu').hidden = true; $('#photo-input').click(); };
for (const id of ['file-input', 'photo-input']) $('#' + id).addEventListener('change', event => { enqueue(event.target.files); event.target.value = ''; });
let queueTimer;
function enqueue(files) {
  if (!['temp', 'files'].includes(state.page)) return;
  const region = state.page === 'temp' ? 'temp' : 'permanent', path = state.path;
  for (const file of files) state.uploads.push({ id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random(), file, region, path, progress: 0, status: 'waiting', error: '' });
  $('#upload-queue').hidden = false; renderQueue(); drainQueue();
}
function renderQueue() {
  clearTimeout(queueTimer);
  const done = state.uploads.filter(task => task.status === 'done').length, failed = state.uploads.filter(task => task.status === 'failed').length;
  $('#queue-summary').textContent = html`${done}/${state.uploads.length} 完成${failed ? html` · ${failed} 失败` : ''}`;
  $('#queue-items').innerHTML = state.uploads.map(task => `<div class="queue-item ${task.status}"><div class="queue-name"><span title="${escape(task.file.name)}">${escape(task.file.name)}</span><span>${task.status === 'done' ? '✓' : task.status === 'failed' ? '✕' : task.status === 'waiting' ? t('等待') : task.progress + '%'}</span></div><div class="queue-track"><div class="queue-progress"></div></div><div class="queue-info">${escape(task.error || `${bytes(task.file.size)} · ${task.region === 'temp' ? t('临时中转') : task.path || t('文件空间')}`)}</div></div>`).join('');
  // CSP 禁止内联样式，进度用 DOM 属性赋值。
  $('#queue-items').querySelectorAll('.queue-progress').forEach((element, index) => { element.removeAttribute('style'); element.style.width = state.uploads[index].progress + '%'; });
  if (!state.uploading) queueTimer = setTimeout(() => { $('#upload-queue').hidden = true; }, 30000);
}
function uploadTask(task) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest(), body = new FormData(); body.append('file', task.file);
    xhr.open('POST', task.region === 'temp' ? '/api/upload/temp' : `/api/upload/permanent?path=${encodeURIComponent(task.path)}`); xhr.setRequestHeader('X-Landisk', '1');
    xhr.upload.onprogress = event => { if (event.lengthComputable) task.progress = Math.min(99, Math.round(event.loaded / event.total * 100)); renderQueue(); };
    xhr.onload = () => { let data; try { data = JSON.parse(xhr.responseText); } catch { return reject(new Error(t('服务器响应无效，请检查服务是否仍在运行。'))); } if (xhr.status >= 200 && xhr.status < 300) resolve(data); else reject(new Error(data.error || t('上传失败。'))); };
    xhr.onerror = () => reject(new Error(t('连接中断，请检查 Wi-Fi 和服务状态后重新上传。'))); xhr.onabort = () => reject(new Error(t('上传已取消。'))); xhr.send(body);
  });
}
async function drainQueue() {
  if (state.uploading) return; state.uploading = true;
  for (;;) {
    const task = state.uploads.find(task => task.status === 'waiting'); if (!task) break;
    task.status = 'uploading'; renderQueue();
    try { await uploadTask(task); task.progress = 100; task.status = 'done'; }
    catch (error) { task.status = 'failed'; task.error = error.message; }
    if (task.status === 'done' && ((state.page === 'temp' && task.region === 'temp') || (state.page === 'files' && task.region === 'permanent' && state.path === task.path))) {
      try { await refresh(true); }
      catch { task.error = t('上传已完成，列表刷新失败。请点右上角刷新列表。'); toast(task.error, true); }
    }
    renderQueue();
  }
  state.uploading = false; renderQueue();
}
$('#close-queue').onclick = () => { $('#upload-queue').hidden = true; };
async function action(name) {
  if (name === 'upload') return uploadMenu();
  if (name === 'refresh') return refresh(true);
  if (name === 'mkdir') { const name = await dialog({ title: t('新建文件夹'), description: t('在当前目录下创建一个文件夹。'), value: '', placeholder: t('文件夹名称'), confirm: t('创建') }); if (!name) return; await api('/api/admin/mkdir', 'POST', { path: state.path, name }); toast(t('文件夹已创建')); return refresh(true); }
  if (name === 'clear-temp') { if (!state.items.length) return toast(t('临时中转已经是空的')); if (!await dialog({ title: t('清空临时中转？'), description: t('将删除所有临时文件，无法恢复。其他设备上传的文件也会被删除。'), confirm: t('清空全部'), danger: true })) return; await api('/api/temp/all', 'DELETE'); toast(t('临时文件已清空')); return refresh(true); }
  if (name === 'clear-recycle') { if (!state.items.length) return toast(t('回收站已经是空的')); if (!await dialog({ title: t('清空回收站？'), description: t('回收站中的所有文件将永久删除，无法恢复。'), confirm: t('永久删除'), danger: true })) return; await api('/api/admin/recycle/purge', 'POST', { all: true }); toast(t('回收站已清空')); return refresh(true); }
}
document.addEventListener('click', async event => {
  const element = event.target.closest('[data-page],[data-directory],[data-select],[data-open],[data-action],[data-file-action],[data-note-action],[data-recycle-action]');
  if (!element) { if (!event.target.closest('#upload-menu,#fab')) $('#upload-menu').hidden = true; return; }
  try {
    if (element.hasAttribute('data-page')) return navigate(element.dataset.page);
    if (element.hasAttribute('data-directory')) return navigate('files', element.dataset.directory);
    if (element.hasAttribute('data-select')) { const id = element.dataset.select; state.selected.has(id) ? state.selected.delete(id) : state.selected.add(id); return updateSelection(); }
    if (element.hasAttribute('data-file-action')) { event.preventDefault(); event.stopPropagation(); return await fileAction(element.dataset.fileAction, element.dataset.id); }
    if (element.hasAttribute('data-open')) return state.selected.size ? (state.selected.has(element.dataset.open) ? state.selected.delete(element.dataset.open) : state.selected.add(element.dataset.open), updateSelection()) : openItem(element.dataset.open);
    if (element.hasAttribute('data-action')) return await action(element.dataset.action);
    if (element.hasAttribute('data-note-action')) {
      const item = state.items.find(item => item.id === element.dataset.id); if (!item) return;
      if (element.dataset.noteAction.startsWith('copy')) { await copy(item.text); toast(t('已复制')); }
      if (element.dataset.noteAction !== 'copy') { if (element.dataset.noteAction === 'delete' && !await dialog({ title: t('删除这张便签？'), description: t('删除后其他设备也将看不到它。'), danger: true, confirm: t('删除') })) return; await api(`/api/messages/${item.id}`, 'DELETE'); await refresh(true); }
    }
    if (element.hasAttribute('data-recycle-action')) {
      const purge = element.dataset.recycleAction === 'purge';
      if (purge && !await dialog({ title: t('永久删除？'), description: t('此操作无法恢复。'), confirm: t('永久删除'), danger: true })) return;
      await api('/api/admin/recycle/' + (purge ? 'purge' : 'restore'), 'POST', { id: element.dataset.id }); toast(purge ? t('已永久删除') : t('已恢复；如遇重名，已自动改名')); await refresh(true);
    }
  } catch (error) { toast(error.message, true); }
});
document.addEventListener('submit', async event => {
  if (!['note-form', 'settings-form'].includes(event.target.id)) return;
  event.preventDefault(); const submit = event.target.querySelector('[type=submit]'); submit.disabled = true;
  try {
    if (event.target.id === 'note-form') { const text = $('#note-text').value; await api('/api/messages', 'POST', { text }); $('#note-text').value = ''; toast(t('便签已发送')); await refresh(true); }
    else { const data = Object.fromEntries(new FormData(event.target)); for (const key of ['port', 'tempMinutes', 'uploadLimitMB', 'recycleDays']) data[key] = Number(data[key]); const result = await api('/api/admin/config', 'PUT', data); toast(result.restartRequired ? t('设置已保存，端口将在重启服务后生效') : t('设置已保存')); await checkStatus(); }
  } catch (error) { toast(error.message, true); } finally { submit.disabled = false; }
});
$('#refresh').onclick = () => refresh(true).catch(error => toast(error.message, true));
$('#search').oninput = event => { state.search = event.target.value.trim().toLowerCase(); renderFiles(); };
$('#type-filter').onchange = event => { state.type = event.target.value; renderFiles(); };
for (const view of ['grid', 'list']) $('#view-' + view).onclick = () => { state.view = view; remember('landisk-view', view); heading(); renderFiles(); };
$('#theme-toggle').onclick = () => { document.documentElement.dataset.theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; remember('landisk-theme', document.documentElement.dataset.theme); setupIcons(); };
$('#cancel-selection').onclick = () => { state.selected.clear(); updateSelection(); };
$('#select-all').onclick = () => { filteredItems().forEach(item => state.selected.add(itemId(item))); updateSelection(); };
$('#batch-download').onclick = () => { if (state.selected.size > 100) return toast(t('每次最多打包 100 项，请分批下载。'), true); location.href = state.page === 'temp' ? '/api/temp/download-batch?ids=' + encodeURIComponent(JSON.stringify([...state.selected])) : '/api/download-batch?paths=' + encodeURIComponent(JSON.stringify([...state.selected])); };
$('#copy-address').onclick = async () => { try { await copy(state.status?.addresses[0] || location.origin); toast(t('地址已复制，在同一 Wi-Fi 下的设备上打开')); } catch (error) { toast(error.message, true); } };
document.addEventListener('keydown', event => {
  if ($('#viewer').open) { if (event.key === 'ArrowLeft') nextViewer(-1); if (event.key === 'ArrowRight') nextViewer(1); return; }
  if (event.key === 'Enter' && event.target.matches('.file-visual')) openItem(event.target.dataset.open);
  if (event.key === '/' && ['temp', 'files'].includes(state.page) && !['INPUT', 'TEXTAREA'].includes(event.target.tagName) && !$('#action-dialog').open) { event.preventDefault(); $('#search').focus(); }
});
let dragDepth = 0;
document.addEventListener('dragenter', event => { if (!event.dataTransfer.types.includes('Files') || !['temp', 'files'].includes(state.page)) return; event.preventDefault(); dragDepth++; $('#drop-target').textContent = state.page === 'temp' ? t('临时中转') : state.path || t('文件空间'); $('#drop-overlay').hidden = false; });
document.addEventListener('dragover', event => { if (event.dataTransfer.types.includes('Files')) event.preventDefault(); });
document.addEventListener('dragleave', () => { dragDepth = Math.max(0, dragDepth - 1); if (!dragDepth) $('#drop-overlay').hidden = true; });
document.addEventListener('drop', event => { event.preventDefault(); dragDepth = 0; $('#drop-overlay').hidden = true; enqueue(event.dataTransfer.files); });
async function checkStatus() {
  try { state.status = await api('/api/status'); state.serverOffset = state.status.serverTime - Date.now(); document.body.classList.remove('offline'); $('#connection-label').textContent = state.status.workspaceReady ? t('服务已连接') : t('工作区不可达'); $('#connection-address').textContent = state.status.addresses[0]?.replace('http://', '') || location.host; heading(); }
  catch { document.body.classList.add('offline'); $('#connection-label').textContent = t('服务已断开'); }
}
window.Landisk = {
  getState: () => ({ region: state.page === 'files' ? 'permanent' : 'temp', path: state.page === 'files' ? state.path : '', version: '1.12' }),
  refresh: () => refresh(true), closePreview: closeViewer,
  isUploading: () => state.uploading,
  languageBusy: () => toast(language === 'en' ? 'Wait for uploads to finish before switching language.' : '请等上传完成再切换语言。', true),
  nativeMode: () => { document.body.classList.add('app-mode'); return true; }
};
localizePage(); setupIcons(); heading();
window.chrome?.webview?.postMessage({ type: 'language', value: language });
await checkStatus();
try { await refresh(); } catch (error) { renderError(error); }
setInterval(() => { if (['temp', 'messages'].includes(state.page) && !document.hidden) refresh().catch(() => {}); }, 5000);
setInterval(updateTimers, 15000);
setInterval(checkStatus, 30000);
if ('serviceWorker' in navigator && window.isSecureContext && !appMode) navigator.serviceWorker.register('/sw.js').catch(() => {});
if (appMode && 'serviceWorker' in navigator) {
  navigator.serviceWorker.getRegistrations().then(registrations => registrations.forEach(registration => registration.unregister())).catch(() => {});
  if ('caches' in window) caches.keys().then(keys => Promise.all(keys.map(key => caches.delete(key)))).catch(() => {});
}
