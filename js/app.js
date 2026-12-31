/* ================== ХРАНИЛИЩЕ ==================
   Локальная копия — в LocalStorage (надёжно, работает офлайн).
   Общая копия — в облаке через js/cloud.js: сайты, добавленные
   на одном устройстве, появляются на всех остальных. */
const LS_KEY = 'qwaak:v1';
const DEFAULTS = {
  sites: [],            // [{id, title, url, desc, category, createdAt, updatedAt}]
  favorites: [],        // [id]
  settings: { theme:'light', glass:true, glassLevel:6, snow:true, anims:true, sort:'new' }
};
function loadState(){
  try{
    const raw = localStorage.getItem(LS_KEY);
    if(!raw) return structuredClone(DEFAULTS);
    const data = JSON.parse(raw);
    return { sites: data.sites||[], favorites: data.favorites||[], settings: Object.assign(structuredClone(DEFAULTS.settings), data.settings||{}) };
  }catch(e){ return structuredClone(DEFAULTS); }
}
function saveState(){ try{ localStorage.setItem(LS_KEY, JSON.stringify(state)); }catch(e){} }
let state = loadState();

/* ================== СИНХРОНИЗАЦИЯ ================== */
let syncTimer = null;
function setCloudStatus(text, cls){
  const el = $('#cloudStatus');
  if(!el) return;
  el.textContent = text;
  el.className = 'cloud-status' + (cls ? ' ' + cls : '');
}
async function syncNow(silent){
  if(!cloudConnected()){
    setCloudStatus('Не подключено — каталог пока только в этом браузере');
    return;
  }
  try{
    const remote = await cloudFetch();
    const before = JSON.stringify(state.sites);
    if(remote) state.sites = mergeCatalog(state.sites, remote.sites);
    saveState();
    try{
      await cloudPush(state.sites);
      const t = new Date().toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'});
      setCloudStatus('Синхронизировано в ' + t, 'ok');
    }catch(e){
      setCloudStatus('Облако прочитано, но записать не удалось: ' + e.message, 'err');
    }
    if(JSON.stringify(state.sites) !== before){
      renderAll();
      if(!silent) toast('Каталог обновлён из облака');
    }
  }catch(e){
    setCloudStatus('Ошибка синхронизации: ' + e.message, 'err');
  }
}
function scheduleSync(){
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => syncNow(true), 1200);
}
async function connectCloudAuto(){
  try{
    const id = await cloudCreate(state.sites);
    cloudSetId(id);
    $('#cloudIdInput').value = id;
    updateCloudUI();
    toast('Облачное хранилище подключено');
    await syncNow(true);
  }catch(e){
    setCloudStatus('Автосоздание не удалось — подключите ID вручную ниже', 'err');
  }
}
function updateCloudUI(){
  const connected = cloudConnected();
  $('#cloudIdInput').value = cloudGetId() || '';
  if(!connected) setCloudStatus('Не подключено — каталог пока только в этом браузере');
}

/* ================== РЕЖИМ ВЛАДЕЛЬЦА ==================
   Каталог открыт для просмотра всем, но публикация, редактирование
   и удаление доступны только владельцу — по коду доступа.
   В коде хранится SHA-256 кода, сам код нигде не сохраняется. */
const OWNER_HASH = 'e4f84fc6a3d382d8b5494920545ae49a849583e8df05ee99b898655f5cbf0ba2';
const OWNER_LS = 'qwaak:owner';
let ownerGateCb = null;
function ownerUnlocked(){ return localStorage.getItem(OWNER_LS) === '1'; }
async function hashText(s){
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2,'0')).join('');
}
function openOwnerGate(cb){
  ownerGateCb = cb;
  $('#ownerPass').value = '';
  $('#ownerOverlay').classList.add('open');
  setTimeout(() => $('#ownerPass').focus(), 60);
}
async function tryUnlock(){
  const h = await hashText($('#ownerPass').value);
  if(h === OWNER_HASH){
    localStorage.setItem(OWNER_LS, '1');
    $('#ownerOverlay').classList.remove('open');
    updateOwnerUI();
    renderAll();
    toast('Режим владельца включён');
    if(ownerGateCb){ const cb = ownerGateCb; ownerGateCb = null; cb(); }
  } else {
    toast('Неверный код доступа');
  }
}
$('#ownerSubmit').addEventListener('click', tryUnlock);
$('#ownerPass').addEventListener('keydown', e => { if(e.key === 'Enter'){ e.preventDefault(); tryUnlock(); } });
$('#ownerCancel').addEventListener('click', () => { $('#ownerOverlay').classList.remove('open'); ownerGateCb = null; });
$('#ownerLogout').addEventListener('click', () => {
  localStorage.removeItem(OWNER_LS);
  updateOwnerUI();
  renderAll();
  toast('Режим владельца выключен');
});
function updateOwnerUI(){
  const on = ownerUnlocked();
  const el = $('#ownerState');
  if(el) el.textContent = on ? 'Активен — вы можете публиковать и редактировать сайты' : 'Выключен — публикация и редактирование скрыты от посетителей';
  $('#ownerLogout').textContent = on ? 'Выйти' : 'Уже выключено';
}

/* ================== КАТЕГОРИИ (справочник) ================== */
const CATEGORIES = ['Игры','Инструменты','Образование','Блог','Портфолио','Магазин','Развлечения','Другое'];

/* ================== СТАРТОВЫЙ КАТАЛОГ (сайты автора) ================== */
const BUILTIN_SITES = [
  { id:'builtin-saturn-explorer', title:'Saturn Explorer',
    url:'https://llevashah2013-afk.github.io/Saturn-Explorer/',
    desc:'Путешествие к Сатурну: 3D-модель планеты, спутники, кольца, космические миссии и викторина. Научные данные — из официальных источников NASA, ESA и МАС.',
    category:'Образование', createdAt:1798645614000, updatedAt:1798645614000 },
  { id:'builtin-rzd-history', title:'История Российских железных дорог',
    url:'https://llevashah2013-afk.github.io/rzd-history/',
    desc:'Интерактивная энциклопедия российских железных дорог: 8 эпох истории, 19 серий локомотивов с фотографиями и характеристиками, 3D-витрина.',
    category:'Образование', createdAt:1798724841000, updatedAt:1798724841000 },
  { id:'builtin-levgpt', title:'LevGPT',
    url:'https://llevashah2013-afk.github.io/LevGPT/',
    desc:'Браузерная онлайн-игра: твой мир — твои правила. Стартовая версия с главным меню: игра, персонаж и настройки; игровой мир в разработке.',
    category:'Игры', createdAt:1798266019000, updatedAt:1798266019000 }
];
/* Стартовые сайты добавляются, если их ещё нет. Удалённые владельцем
   не возвращаются: их id запоминается в qwaak:builtinRemoved. */
function ensureBuiltinSites(){
  let removed = [];
  try{ removed = JSON.parse(localStorage.getItem('qwaak:builtinRemoved')||'[]'); }catch(e){}
  let changed = false;
  for(const s of BUILTIN_SITES){
    if(removed.includes(s.id)) continue;
    if(!state.sites.some(x => (x.url||'').toLowerCase() === s.url.toLowerCase())){
      state.sites.push({ ...s });
      changed = true;
    }
  }
  if(changed) saveState();
}

/* ================== УТИЛИТЫ ================== */
const $ = s => document.querySelector(s);
const $$ = s => Array.from(document.querySelectorAll(s));
const esc = s => String(s??'').replace(/[&<>]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;'})[c]).replace(new RegExp(String.fromCharCode(34), 'g'), '&quot;');
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2,8);
function normalizeUrl(raw){
  let v = (raw||'').trim();
  if(!v) return null;
  if(!/^https?:\/\//i.test(v)) v = 'https://' + v;
  try{ const u = new URL(v); if(!u.hostname || !u.hostname.includes('.')) return null; return u.href; }
  catch(e){ return null; }
}
function hostOf(url){ try{ return new URL(url).hostname.replace(/^www\./,''); }catch(e){ return url; } }
function fmtDate(ts){
  return new Date(ts).toLocaleDateString('ru-RU',{ day:'numeric', month:'long', year:'numeric' });
}
function plural(n, a, b, c){
  const m = n % 100, d = n % 10;
  if(m >= 11 && m <= 14) return c;
  if(d === 1) return a;
  if(d >= 2 && d <= 4) return b;
  return c;
}
function toast(msg){
  $('#toastText').textContent = msg;
  const t = $('#toast'); t.classList.add('show');
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 2600);
}

/* ================== НАВИГАЦИЯ ================== */
let currentSection = 'home';
function goTo(name){
  currentSection = name;
  $$('.section').forEach(s => s.classList.remove('active'));
  const el = $('#section-' + name);
  if(el) el.classList.add('active');
  $$('[data-nav]').forEach(b => b.classList.toggle('active', b.dataset.nav === name));
  window.scrollTo({ top:0, behavior: state.settings.anims ? 'smooth' : 'auto' });
}
document.addEventListener('click', e => {
  const btn = e.target.closest('[data-nav]');
  if(!btn) return;
  e.preventDefault();
  const name = btn.dataset.nav;
  if(name === 'add'){
    if(!ownerUnlocked()){ openOwnerGate(() => goTo('add')); return; }
    if(editingId === null) preparePublish(null);
  }
  goTo(name);
});

/* ================== КАРТОЧКИ ================== */
function cardHTML(site){
  const host = hostOf(site.url);
  const fav = state.favorites.includes(site.id);
  const monogram = esc((site.title || host).trim().charAt(0).toUpperCase() || '?');
  const icon = `<div class="site-icon" data-host="${esc(host)}"><span>${monogram}</span></div>`;
  return `<article class="card glass" data-id="${site.id}">
    ${fav ? `<span class="fav-badge" title="В избранном"><svg viewBox="0 0 24 24"><path d="M12 2.6l2.9 5.9 6.5.9-4.7 4.6 1.1 6.4L12 17.4l-5.8 3 1.1-6.4L2.6 9.4l6.5-.9z"/></svg></span>` : ''}
    <div class="card-top" data-act="info" role="button" tabindex="0" title="Подробнее о сайте">
      ${icon}
      <div style="min-width:0">
        <div class="card-title">${esc(site.title)}</div>
        <div class="card-url"><svg viewBox="0 0 24 24"><path d="M10 13a5 5 0 0 0 7 0l2.5-2.5a5 5 0 0 0-7-7L11 5"/><path d="M14 11a5 5 0 0 0-7 0l-2.5 2.5a5 5 0 0 0 7 7L13 19"/></svg>${esc(host)}</div>
      </div>
    </div>
    <p class="card-desc">${esc(site.desc) || 'Описание пока не добавлено.'}</p>
    <div class="card-meta"><span>${fmtDate(site.createdAt)}</span>${site.category ? `<span class="cat-badge">${esc(site.category)}</span>` : ''}</div>
    <div class="card-actions">
      <a class="open" href="${esc(site.url)}" target="_blank" rel="noopener noreferrer" title="Открыть сайт в новой вкладке">Открыть<svg viewBox="0 0 24 24"><path d="M14 4h6v6"/><path d="M20 4 11 13"/><path d="M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4"/></svg></a>
      <button class="mini-btn fav-btn ${fav?'fav-on':''}" data-act="fav" title="В избранное" aria-label="Добавить или убрать из избранного"><svg viewBox="0 0 24 24"><path d="M12 2.6l2.9 5.9 6.5.9-4.7 4.6 1.1 6.4L12 17.4l-5.8 3 1.1-6.4L2.6 9.4l6.5-.9z"/></svg></button>
      ${ownerUnlocked() ? `<button class="mini-btn" data-act="edit" title="Редактировать" aria-label="Редактировать сайт"><svg viewBox="0 0 24 24"><path d="M17 3.5a2.1 2.1 0 0 1 3 3L8 18.6l-4 1 1-4z"/></svg></button>
      <button class="mini-btn" data-act="del" title="Удалить" aria-label="Удалить сайт"><svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2m3 0-1 13a2 2 0 0 1-2 1.9H10a2 2 0 0 1-2-1.9L7 7"/></svg></button>` : ''}
    </div>
  </article>`;
}

/* ================== ОТРИСОВКА ================== */
function sortSites(list){
  const s = state.settings.sort;
  const arr = [...list];
  if(s === 'new') arr.sort((a,b) => b.createdAt - a.createdAt);
  else if(s === 'old') arr.sort((a,b) => a.createdAt - b.createdAt);
  else arr.sort((a,b) => a.title.localeCompare(b.title,'ru'));
  return arr;
}
function emptyHTML(icon, title, text, withBtn){
  return `<div class="empty">
    <div class="eicon">${icon}</div><h3>${title}</h3><p>${text}</p>
    ${withBtn ? `<button class="btn-primary" data-nav="add"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>Опубликовать первый сайт</button>` : ''}
  </div>`;
}
const E_ICON_SITE = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.6 3.8 5.7 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.7-3.8-9S9.5 5.6 12 3z"/></svg>';
const E_ICON_FAV = '<svg viewBox="0 0 24 24"><path d="M12 2.6l2.9 5.9 6.5.9-4.7 4.6 1.1 6.4L12 17.4l-5.8 3 1.1-6.4L2.6 9.4l6.5-.9z"/></svg>';
const E_ICON_SEARCH = '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.8-3.8"/></svg>';

function renderMain(){
  const sites = sortSites(state.sites);
  $('#statTotal').textContent = state.sites.length;
  $('#statFav').textContent = state.favorites.length;
  const week = Date.now() - 7*24*3600*1000;
  $('#statNew').textContent = state.sites.filter(s => s.createdAt > week).length;
  const recent = sites.slice(0,4);
  $('#recentGrid').innerHTML = recent.map(cardHTML).join('');
  $('#recentEmpty').innerHTML = recent.length ? '' : emptyHTML(E_ICON_SITE,'Каталог пока пустой','Опубликуйте первый сайт — он появится здесь и в общем каталоге.', true);
  const favs = sites.filter(s => state.favorites.includes(s.id)).slice(0,4);
  $('#favGrid').innerHTML = favs.map(cardHTML).join('');
  $('#favEmpty').innerHTML = favs.length ? '' : emptyHTML(E_ICON_FAV,'Избранное пустое','Отметьте сайты звёздочкой на карточке — и они появятся тут.', false);
}
function renderCatalog(){
  const q = $('#searchInput').value.trim().toLowerCase();
  let sites = sortSites(state.sites);
  if(q) sites = sites.filter(s => (s.title + ' ' + (s.desc||'') + ' ' + hostOf(s.url)).toLowerCase().includes(q));
  $('#catalogCount').textContent = state.sites.length + ' ' + plural(state.sites.length,'сайт','сайта','сайтов');
  $('#catalogGrid').innerHTML = sites.map(cardHTML).join('');
  $('#catalogEmpty').innerHTML = sites.length ? '' :
    (state.sites.length ? emptyHTML(E_ICON_SEARCH,'Ничего не нашлось','Попробуйте изменить запрос — поиск идёт по названию, описанию и адресу сайта.', false)
                        : emptyHTML(E_ICON_SITE,'Здесь пока пусто','Добавьте свой первый сайт — начните с кнопки ниже.', true));
}
function renderFavorites(){
  const sites = sortSites(state.sites).filter(s => state.favorites.includes(s.id));
  $('#favCount').textContent = sites.length;
  $('#favGridFull').innerHTML = sites.map(cardHTML).join('');
  $('#favFullEmpty').innerHTML = sites.length ? '' : emptyHTML(E_ICON_FAV,'В избранном пока ничего нет','Нажмите звёздочку на карточке любого сайта, чтобы закрепить его здесь.', state.sites.length === 0);
}
function renderCategories(){
  const counts = {};
  state.sites.forEach(s => { const c = (s.category||'').trim(); if(c) counts[c] = (counts[c]||0)+1; });
  const cats = Object.keys(counts).sort((a,b) => a.localeCompare(b,'ru'));
  let html = `<button class="chip ${activeCat===''?'active':''}" data-cat="">Все <b>${state.sites.length}</b></button>`;
  for(const c of cats) html += `<button class="chip ${activeCat===c?'active':''}" data-cat="${esc(c)}">${esc(c)} <b>${counts[c]}</b></button>`;
  $('#catChips').innerHTML = html;
  $('#catTotal').textContent = state.sites.length;
  let sites = sortSites(state.sites);
  if(activeCat) sites = sites.filter(s => (s.category||'') === activeCat);
  $('#catGrid').innerHTML = sites.map(cardHTML).join('');
  $('#catEmpty').innerHTML = sites.length ? '' :
    (state.sites.length ? emptyHTML(E_ICON_SITE,'В этой категории пока пусто','Выберите другую категорию — или опубликуйте сайт и укажите её у него.', false)
                        : emptyHTML(E_ICON_SITE,'Сайтов пока нет','Опубликуйте первый сайт — и категории появятся здесь.', true));
}
function renderMine(){
  const sites = sortSites(state.sites);
  $('#mineCount').textContent = sites.length + ' ' + plural(sites.length,'сайт','сайта','сайтов');
  $('#mineGrid').innerHTML = sites.map(cardHTML).join('');
  $('#mineEmpty').innerHTML = sites.length ? '' : emptyHTML(E_ICON_SITE,'Здесь пока ничего нет','Все ваши опубликованные проекты появятся в этом списке.', true);
}
function renderDetail(id){
  const site = state.sites.find(s => s.id === id);
  if(!site){ detailId = null; goTo('catalog'); return; }
  detailId = id;
  const host = hostOf(site.url);
  const fav = state.favorites.includes(site.id);
  const cat = (site.category||'').trim();
  const monogram = esc((site.title || host).trim().charAt(0).toUpperCase() || '?');
  $('#detailBox').innerHTML = `<div class="detail-card glass">
    <div class="detail-head">
      <div class="site-icon" data-host="${esc(host)}"><span>${monogram}</span></div>
      <div style="min-width:0;flex:1">
        <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">
          <div class="detail-title">${esc(site.title)}</div>
          ${cat ? `<span class="cat-badge">${esc(cat)}</span>` : `<span class="cat-badge">Без категории</span>`}
        </div>
        <div class="detail-url">${esc(site.url)}</div>
      </div>
    </div>
    <p class="detail-desc">${esc(site.desc) || 'Описание пока не добавлено.'}</p>
    <div class="detail-meta">
      <div><strong>Адрес</strong>${esc(host)}</div>
      <div><strong>Категория</strong>${esc(cat) || 'Без категории'}</div>
      <div><strong>Добавлен</strong>${fmtDate(site.createdAt)}</div>
      <div><strong>Обновлён</strong>${site.updatedAt ? fmtDate(site.updatedAt) : fmtDate(site.createdAt)}</div>
    </div>
    <div class="detail-actions">
      <a class="btn-primary" href="${esc(site.url)}" target="_blank" rel="noopener noreferrer">Открыть сайт<svg viewBox="0 0 24 24"><path d="M14 4h6v6"/><path d="M20 4 11 13"/><path d="M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4"/></svg></a>
      <button class="btn-ghost" data-act="fav"><svg viewBox="0 0 24 24"><path d="M12 2.6l2.9 5.9 6.5.9-4.7 4.6 1.1 6.4L12 17.4l-5.8 3 1.1-6.4L2.6 9.4l6.5-.9z"/></svg>${fav ? 'В избранном' : 'В избранное'}</button>
      ${ownerUnlocked() ? `<button class="btn-secondary" data-act="edit">Редактировать</button>
      <button class="btn-danger" data-act="del">Удалить</button>` : ''}
    </div>
  </div>`;
}
function renderAll(){
  renderMain(); renderCatalog(); renderCategories(); renderMine(); renderFavorites();
  if(currentSection === 'detail' && detailId) renderDetail(detailId);
  hydrateIcons(); saveState();
}

/* ================== ПУБЛИКАЦИЯ / РЕДАКТИРОВАНИЕ ================== */
let editingId = null;
let detailId = null;
let activeCat = '';
function preparePublish(site){
  editingId = site ? site.id : null;
  $('#publishTitle').innerHTML = site ? 'Редактировать <em>сайт</em>' : 'Опубликовать <em>новый сайт</em>';
  $('#publishSub').textContent = site
    ? 'Внесите изменения и сохраните — каталог обновится сразу.'
    : 'Вставьте ссылку на ваш сайт, придумайте название и добавьте краткое описание — через пару секунд он появится в каталоге Qwaak Website.';
  $('#publishLabel').textContent = site ? 'Сохранить изменения' : 'Опубликовать';
  $('#inTitle').value = site ? site.title : '';
  $('#inUrl').value = site ? site.url : '';
  $('#inDesc').value = site ? (site.desc||'') : '';
  $('#inCat').value = site ? (site.category||'') : '';
  $('#fTitle').classList.remove('invalid'); $('#fUrl').classList.remove('invalid');
}
$('#siteForm').addEventListener('submit', async e => {
  e.preventDefault();
  const title = $('#inTitle').value.trim();
  const url = normalizeUrl($('#inUrl').value);
  const desc = $('#inDesc').value.trim();
  const category = $('#inCat').value || '';
  let ok = true;
  $('#fTitle').classList.toggle('invalid', !title); if(!title) ok = false;
  $('#fUrl').classList.toggle('invalid', !url); if(!url) ok = false;
  if(!ok){ toast('Проверьте название и ссылку'); return; }
  const dup = state.sites.find(s => s.url === url && s.id !== editingId);
  if(dup){ $('#fUrl').classList.add('invalid'); toast('Такая ссылка уже есть в каталоге'); return; }
  if(editingId){
    const site = state.sites.find(s => s.id === editingId);
    if(site){
      Object.assign(site, { title, url, desc, category, updatedAt: Date.now() });
      toast('Изменения сохранены');
      const savedId = editingId;
      editingId = null;
      renderAll();
      if(cloudConnected()) scheduleSync(); else connectCloudAuto();
      renderDetail(savedId);
      goTo('detail');
      return;
    }
    editingId = null;
  }
  state.sites.push({ id: uid(), title, url, desc, category, createdAt: Date.now(), updatedAt: Date.now() });
  toast('Сайт опубликован');
  preparePublish(null);
  renderAll();
  if(cloudConnected()) scheduleSync(); else connectCloudAuto();
  goTo('catalog');
});
$('#publishReset').addEventListener('click', () => { preparePublish(null); toast('Форма очищена'); });
$('#inUrl').addEventListener('input', () => $('#fUrl').classList.remove('invalid'));

/* ================== ДЕЙСТВИЯ НА КАРТОЧКАХ ================== */
document.addEventListener('click', e => {
  const btn = e.target.closest('[data-act]');
  if(!btn) return;
  const card = btn.closest('.card');
  const site = card ? state.sites.find(s => s.id === card.dataset.id) : (detailId ? state.sites.find(s => s.id === detailId) : null);
  if(!site) return;
  const act = btn.dataset.act;
  if(act === 'info'){ renderDetail(site.id); goTo('detail'); return; }
  if(act === 'fav'){
    const i = state.favorites.indexOf(site.id);
    if(i >= 0){ state.favorites.splice(i,1); toast('Убрано из избранного'); }
    else { state.favorites.push(site.id); toast('Добавлено в избранное'); }
    renderAll();
  }else if(act === 'edit'){
    const run = () => { preparePublish(site); goTo('add'); };
    if(ownerUnlocked()) run(); else openOwnerGate(run);
  }else if(act === 'del'){
    if(!ownerUnlocked()){ openOwnerGate(() => doDelete(site)); return; }
    doDelete(site);
  }
});
function doDelete(site){
  askConfirm('Удалить сайт?', '«' + site.title + '» будет удалён из каталога. Действие нельзя отменить.', () => {
    if(site.id.startsWith('builtin-')){
      let rem = [];
      try{ rem = JSON.parse(localStorage.getItem('qwaak:builtinRemoved')||'[]'); }catch(e){}
      if(!rem.includes(site.id)){ rem.push(site.id); localStorage.setItem('qwaak:builtinRemoved', JSON.stringify(rem)); }
    }
    state.sites = state.sites.filter(s => s.id !== site.id);
      state.favorites = state.favorites.filter(id => id !== site.id);
      const wasDetail = detailId === site.id;
      if(wasDetail) detailId = null;
      renderAll(); toast('Сайт удалён');
      if(cloudConnected()) scheduleSync();
      if(wasDetail) goTo('catalog');
    });
}

/* ================== ПОДТВЕРЖДЕНИЕ УДАЛЕНИЯ ================== */
let confirmCb = null;
function askConfirm(title, text, cb){
  $('#confirmTitle').textContent = title;
  $('#confirmText').textContent = text;
  confirmCb = cb;
  $('#confirmOverlay').classList.add('open');
}
$('#confirmYes').addEventListener('click', () => {
  $('#confirmOverlay').classList.remove('open');
  if(confirmCb) confirmCb(); confirmCb = null;
});
$('#confirmNo').addEventListener('click', () => { $('#confirmOverlay').classList.remove('open'); confirmCb = null; });

/* ================== МОДАЛКИ: закрытие ================== */
$$('.overlay').forEach(ov => ov.addEventListener('click', e => { if(e.target === ov) ov.classList.remove('open'); }));
document.addEventListener('keydown', e => { if(e.key === 'Escape') $$('.overlay.open').forEach(ov => ov.classList.remove('open')); });

/* ================== ПОИСК И СОРТИРОВКА ================== */
$('#searchInput').addEventListener('input', renderCatalog);
$$('.sort button').forEach(b => b.addEventListener('click', () => {
  state.settings.sort = b.dataset.sort;
  $$('.sort button').forEach(x => x.classList.toggle('active', x === b));
  renderCatalog(); saveState();
}));

/* ================== КАТЕГОРИИ ================== */
document.addEventListener('click', e => {
  const chip = e.target.closest('[data-cat]');
  if(!chip) return;
  activeCat = chip.dataset.cat;
  renderCategories();
});
(function fillCatSelect(){
  $('#inCat').innerHTML = '<option value="">Без категории</option>' + CATEGORIES.map(c => `<option value="${c}">${c}</option>`).join('');
})();

/* ================== НАСТРОЙКИ ================== */
const GLASS_STEPS = Array.from({length:21}, (_,i) => i*5); // 0%, 5%, 10% … 100%
function applySettings(){
  const st = state.settings;
  document.documentElement.dataset.theme = st.theme;
  document.documentElement.classList.toggle('no-anim', !st.anims);
  const lvl = st.glass ? GLASS_STEPS[st.glassLevel] : 0;
  const r = document.documentElement.style;
  r.setProperty('--glass-blur', (lvl/100*16).toFixed(1) + 'px');
  r.setProperty('--glass-alpha', (1 - lvl/100*.5).toFixed(3));
  r.setProperty('--glass-sat', lvl === 0 ? '1' : (1 + lvl/100*.5).toFixed(2));
  if(lvl === 0){ r.setProperty('--glass-bg', 'var(--panel)'); r.setProperty('--glass-border', 'var(--line)'); }
  else { r.removeProperty('--glass-bg'); r.removeProperty('--glass-border'); }
  $('#glassLevelLabel').textContent = lvl + '%';
  $('#glassSlider').value = st.glassLevel;
  $('#glassSlider').style.setProperty('--fill', (st.glassLevel/(GLASS_STEPS.length-1)*100) + '%');
  $('#glassSwitch').classList.toggle('on', st.glass);
  $('#glassSwitch').setAttribute('aria-checked', st.glass);
  $('#glassLevelRow').style.opacity = st.glass ? '1' : '.45';
  $('#snowSwitch').classList.toggle('on', st.snow);
  $('#snowSwitch').setAttribute('aria-checked', st.snow);
  $('#animSwitch').classList.toggle('on', st.anims);
  $('#animSwitch').setAttribute('aria-checked', st.anims);
  $('#themeLight').classList.toggle('active', st.theme === 'light');
  $('#themeDark').classList.toggle('active', st.theme === 'dark');
  $$('.sort button').forEach(x => x.classList.toggle('active', x.dataset.sort === st.sort));
  if(st.snow) startSnow(); else stopSnow();
}
$('#glassSwitch').addEventListener('click', () => { state.settings.glass = !state.settings.glass; applySettings(); saveState(); toast(state.settings.glass ? 'Liquid Glass включён' : 'Liquid Glass выключен'); });
$('#glassSlider').addEventListener('input', e => { state.settings.glassLevel = +e.target.value; applySettings(); saveState(); });
$('#snowSwitch').addEventListener('click', () => { state.settings.snow = !state.settings.snow; applySettings(); saveState(); });
$('#animSwitch').addEventListener('click', () => { state.settings.anims = !state.settings.anims; applySettings(); saveState(); });
$('#themeLight').addEventListener('click', () => { state.settings.theme = 'light'; applySettings(); saveState(); });
$('#themeDark').addEventListener('click', () => { state.settings.theme = 'dark'; applySettings(); saveState(); });
function clearCatalog(){
  askConfirm('Очистить каталог?', 'Все добавленные сайты будут удалены и на этом устройстве, и в облаке. Действие нельзя отменить.', () => {
    state.sites = []; activeCat = ''; renderAll();
    if(cloudConnected()) scheduleSync();
    toast('Каталог очищен');
  });
}
$('#clearAllBtn').addEventListener('click', () => {
  if(ownerUnlocked()) clearCatalog();
  else openOwnerGate(clearCatalog);
});
$('#resetSettingsBtn').addEventListener('click', () => {
  state.settings = structuredClone(DEFAULTS.settings);
  activeCat = '';
  applySettings(); renderAll(); toast('Настройки сброшены');
});
$('#topAddBtn').addEventListener('click', () => { preparePublish(null); goTo('add'); });

/* ================== ОБЛАКО: КНОПКИ НАСТРОЕК ================== */
$('#cloudCreate').addEventListener('click', async () => {
  const btn = $('#cloudCreate');
  btn.disabled = true;
  setCloudStatus('Создаём хранилище…');
  try{
    const id = await cloudCreate(state.sites);
    cloudSetId(id);
    updateCloudUI();
    toast('Хранилище создано');
    await syncNow(true);
  }catch(e){
    setCloudStatus('Автосоздание заблокировано сервисом — создайте хранилище вручную (см. шаг 1 ниже)', 'err');
  }
  btn.disabled = false;
});
$('#cloudApply').addEventListener('click', () => {
  const v = $('#cloudIdInput').value.trim();
  if(!v || v.length < 8){ toast('Вставьте корректный ID хранилища'); return; }
  cloudSetId(v);
  updateCloudUI();
  toast('Хранилище подключено');
  syncNow(false);
});
$('#cloudRefresh').addEventListener('click', () => syncNow(false));
$('#cloudDisconnect').addEventListener('click', () => {
  askConfirm('Отключить облако?', 'Каталог останется в LocalStorage на всех устройствах, но перестанет обновляться из интернета.', () => {
    cloudClear(); updateCloudUI(); toast('Облако отключено');
  });
});

/* ================== РЕЗЕРВНАЯ КОПИЯ ================== */
$('#dataOpen').addEventListener('click', () => {
  $('#dataText').value = JSON.stringify({ sites: state.sites, favorites: state.favorites }, null, 2);
  $('#dataOverlay').classList.add('open');
});
$('#dataCopy').addEventListener('click', async () => {
  const text = $('#dataText').value;
  try{
    await navigator.clipboard.writeText(text);
    toast('Скопировано в буфер обмена');
  }catch(e){
    $('#dataText').select();
    document.execCommand('copy');
    toast('Скопировано');
  }
});
$('#dataApply').addEventListener('click', () => {
  try{
    const data = JSON.parse($('#dataText').value);
    if(!data || !Array.isArray(data.sites)) throw new Error('не массив sites');
    state.sites = data.sites;
    if(Array.isArray(data.favorites)) state.favorites = data.favorites;
    activeCat = '';
    renderAll();
    $('#dataOverlay').classList.remove('open');
    toast('Каталог восстановлен из копии');
    if(cloudConnected()) scheduleSync();
  }catch(e){
    toast('Не удалось прочитать данные: ' + e.message);
  }
});

/* ================== СНЕГ ================== */
const snowCanvas = $('#snow');
let snowRAF = null;
function startSnow(){
  if(snowRAF) return;
  const ctx = snowCanvas.getContext('2d');
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  function resize(){ snowCanvas.width = innerWidth*dpr; snowCanvas.height = innerHeight*dpr; ctx.setTransform(dpr,0,0,dpr,0,0); }
  resize();
  const N = Math.min(120, Math.round(innerWidth/12));
  const flakes = Array.from({length:N}, () => ({
    x: Math.random()*innerWidth, y: Math.random()*innerHeight,
    r: 0.9 + Math.random()*2.4, v: 0.35 + Math.random()*1.3,
    drift: Math.random()*2*Math.PI, ds: 0.004 + Math.random()*0.02, o: 0.2 + Math.random()*0.5
  }));
  const onResize = () => resize();
  window.addEventListener('resize', onResize);
  const isDark = () => document.documentElement.dataset.theme === 'dark';
  (function loop(){
    ctx.clearRect(0,0,innerWidth,innerHeight);
    ctx.fillStyle = isDark() ? 'rgba(233,220,200,.85)' : 'rgba(255,255,255,.9)';
    for(const f of flakes){
      f.y += f.v; f.drift += f.ds; f.x += Math.sin(f.drift)*0.35;
      if(f.y > innerHeight + 6){ f.y = -6; f.x = Math.random()*innerWidth; }
      ctx.globalAlpha = f.o;
      ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, Math.PI*2); ctx.fill();
    }
    ctx.globalAlpha = 1;
    snowRAF = requestAnimationFrame(loop);
  })();
  stopSnow._cleanup = () => window.removeEventListener('resize', onResize);
}
function stopSnow(){
  if(snowRAF){ cancelAnimationFrame(snowRAF); snowRAF = null; }
  if(stopSnow._cleanup){ stopSnow._cleanup(); stopSnow._cleanup = null; }
  const ctx = snowCanvas.getContext('2d');
  ctx.setTransform(1,0,0,1,0,0); ctx.clearRect(0,0,snowCanvas.width,snowCanvas.height);
}

/* ================== ИКОНКИ САЙТОВ ================== */
function hydrateIcons(){
  $$('.site-icon').forEach(box => {
    if(box.dataset.done) return;
    box.dataset.done = '1';
    const host = box.dataset.host;
    const img = new Image();
    img.alt = '';
    img.onload = () => { box.innerHTML = ''; img.className = 'icon-fav'; box.appendChild(img); };
    img.src = 'https://www.google.com/s2/favicons?domain=' + encodeURIComponent(host) + '&sz=128';
  });
}

/* ================== СТАРТ ================== */
ensureBuiltinSites();
applySettings();
renderAll();
updateCloudUI();
updateOwnerUI();
syncNow(true);
