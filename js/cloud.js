/* ================== ОБЛАЧНОЕ ХРАНИЛИЩЕ ==================
   Каталог синхронизируется через бесплатный сервис jsonblob.com:
   один общий JSON-документ, доступный с любого устройства.
   ID хранилища хранится локально; если указать один и тот же ID
   на двух устройствах — они увидят один каталог.
   Замена провайдера: достаточно переписать функции ниже,
   сохранив их имена — остальной код менять не нужно. */

const CLOUD_API = 'https://jsonblob.com/api/jsonBlob';
const CLOUD_LS  = 'qwaak:cloudId';
/* Общий ID хранилища: прописывается в код после подключения,
   тогда синхронизация включается сама на всех устройствах. */
const CLOUD_DEFAULT_ID = null;

let cloudId = localStorage.getItem(CLOUD_LS) || CLOUD_DEFAULT_ID || null;

function cloudConnected(){
  return !!cloudId;
}
function cloudGetId(){
  return cloudId;
}
function cloudSetId(id){
  cloudId = (id || '').trim() || null;
  if(cloudId) localStorage.setItem(CLOUD_LS, cloudId);
  else localStorage.removeItem(CLOUD_LS);
}
function cloudClear(){
  cloudId = null;
  localStorage.removeItem(CLOUD_LS);
}

/* Прочитать каталог из облака. Возвращает {sites:[…]} или null. */
async function cloudFetch(){
  if(!cloudId) return null;
  const resp = await fetch(CLOUD_API + '/' + cloudId, {
    headers: { 'Accept': 'application/json' }
  });
  if(!resp.ok) throw new Error('GET ' + resp.status);
  const data = await resp.json();
  if(data && Array.isArray(data.sites)) return data;
  return { sites: [] };
}

/* Записать каталог в облако (PUT — полная замена). */
async function cloudPush(data){
  if(!cloudId) throw new Error('нет хранилища');
  const resp = await fetch(CLOUD_API + '/' + cloudId, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
    body: JSON.stringify({ version: 1, sites: data })
  });
  if(!resp.ok) throw new Error('PUT ' + resp.status);
  return true;
}

/* Создать новое хранилище и вернуть его ID. */
async function cloudCreate(initialSites){
  const resp = await fetch(CLOUD_API, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
    body: JSON.stringify({ version: 1, sites: initialSites })
  });
  if(!resp.ok) throw new Error('POST ' + resp.status);
  let id = resp.headers.get('X-jsonblob') || resp.headers.get('X-jsonBlob') || null;
  if(!id){
    const loc = resp.headers.get('Location') || '';
    if(loc) id = loc.replace(/\/+$/, '').split('/').pop();
  }
  if(!id) throw new Error('не удалось получить ID');
  return id;
}

/* Слить два каталога: объединение по id; при конфликте побеждает
   запись с более свежим updatedAt. Повторяющиеся URL считаются
   одним сайтом — остаётся самая свежая версия. */
function mergeCatalog(a, b){
  const byId = new Map();
  for(const s of (a || [])) byId.set(s.id, { ...s });
  for(const s of (b || [])){
    const old = byId.get(s.id);
    if(!old) byId.set(s.id, { ...s });
    else if((s.updatedAt || 0) >= (old.updatedAt || 0)) byId.set(s.id, { ...s });
  }
  const byUrl = new Map();
  for(const s of byId.values()){
    const k = (s.url || '').toLowerCase();
    const old = byUrl.get(k);
    if(!old) byUrl.set(k, s);
    else if((s.updatedAt || 0) > (old.updatedAt || 0)) byUrl.set(k, s);
  }
  return Array.from(byUrl.values());
}
