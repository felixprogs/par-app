const API_BASE = "";
const tg = window.Telegram?.WebApp;
tg?.ready(); tg?.expand();
try{ tg?.setHeaderColor?.('#1c130d'); tg?.setBackgroundColor?.('#1c130d'); }catch(e){}
const CAT_ICONS = {"Кофе":"i-coffee","Чай":"i-tea","Выпечка":"i-croissant","Еда":"i-sandwich"};
// Curated product photos (Unsplash CDN, direct file URLs — no redirects, cache-friendly)
const PHOTO_MAP = {
  // coffee
  espresso:"https://images.unsplash.com/photo-1510707577719-ae7c14805e3a?w=800&q=70",
  americano:"https://images.unsplash.com/photo-1521302200778-33500795e128?w=800&q=70",
  cappuccino:"https://images.unsplash.com/photo-1534778101976-62847782c213?w=800&q=70",
  latte:"https://images.unsplash.com/photo-1461023058943-07fcbe16d735?w=800&q=70",
  flat:"https://images.unsplash.com/photo-1517701550927-30cf4ba1dba5?w=800&q=70",
  raf:"https://images.unsplash.com/photo-1572442388796-11668a67e53d?w=800&q=70",
  mocha:"https://images.unsplash.com/photo-1578314675249-a6910f80cc4e?w=800&q=70",
  cortado:"https://images.unsplash.com/photo-1585494156145-1c60a4fe952b?w=800&q=70",
  // tea
  black_tea:"https://images.unsplash.com/photo-1544787219-7f47ccb76574?w=800&q=70",
  green_tea:"https://images.unsplash.com/photo-1627435601361-ec25f5b1d0e5?w=800&q=70",
  matcha:"https://images.unsplash.com/photo-1536520002442-39764a41e987?w=800&q=70",
  chai:"https://images.unsplash.com/photo-1571934811356-5cc061b6821f?w=800&q=70",
  // pastry
  croissant:"https://images.unsplash.com/photo-1555507036-ab1f4038808a?w=800&q=70",
  bun:"https://images.unsplash.com/photo-1509365465985-25d11c17e812?w=800&q=70",
  muffin:"https://images.unsplash.com/photo-1587668178277-295251f900ce?w=800&q=70",
  cookie:"https://images.unsplash.com/photo-1499636136210-6f4ee915583e?w=800&q=70",
  cake:"https://images.unsplash.com/photo-1565958011703-44f9829ba187?w=800&q=70",
  // food
  sandwich:"https://images.unsplash.com/photo-1528735602780-2552fd46c7af?w=800&q=70",
  bagel:"https://images.unsplash.com/photo-1585478259715-876a6a81fc08?w=800&q=70",
  salad:"https://images.unsplash.com/photo-1546069901-ba9599a7e63c?w=800&q=70",
  wrap:"https://images.unsplash.com/photo-1550507992-eb63ffee0847?w=800&q=70",
};
const KEYWORDS = [
  ["espresso",["эспрессо","espresso"]],
  ["americano",["американо","americano"]],
  ["cappuccino",["капучино","cappuc"]],
  ["latte",["латте","latte"]],
  ["flat",["флэт","flat"]],
  ["raf",["раф"]],
  ["mocha",["мокко","мокка","mocha"]],
  ["cortado",["кортадо","cortado"]],
  ["matcha",["матча","matcha"]],
  ["chai",["масала","чай масала","chai"]],
  ["green_tea",["зелён","зелен","green"]],
  ["black_tea",["чёрн","черн","black tea","чай"]],
  ["croissant",["круассан","croissant"]],
  ["bun",["булочк","булка","синнабон","cinnamon","bun"]],
  ["muffin",["маффин","кекс","muffin"]],
  ["cookie",["печенье","cookie"]],
  ["cake",["торт","пирог","cake","чизкейк"]],
  ["bagel",["бейгл","бублик","bagel"]],
  ["sandwich",["сэндвич","бутерброд","sandwich"]],
  ["wrap",["ролл","врап","wrap"]],
  ["salad",["салат","salad","боул","bowl"]],
];
const CAT_FALLBACK_KEY = {"Кофе":"cappuccino","Чай":"black_tea","Выпечка":"croissant","Еда":"sandwich"};
function photoFor(item, categoryName){
  if(item.image_url) return item.image_url;
  const hay = (item.name + " " + (item.id||"")).toLowerCase();
  for(const [key,kws] of KEYWORDS){
    if(kws.some(k => hay.includes(k))) return PHOTO_MAP[key];
  }
  return PHOTO_MAP[CAT_FALLBACK_KEY[categoryName]] || PHOTO_MAP.cappuccino;
}
let MENU_DATA = null;
let cart = {};
let activeCategory = "__all__";
let showFavOnly = false;
let lastOrder = null;
let pollTimer = null;
const favorites = new Set(JSON.parse(localStorage.getItem('par_favorites') || '[]'));
const history = JSON.parse(localStorage.getItem('par_history') || '[]');
function saveFavorites(){ localStorage.setItem('par_favorites', JSON.stringify([...favorites])); }
function saveHistory(){ localStorage.setItem('par_history', JSON.stringify(history)); }
function toast(msg, icon="i-check"){
  const el = document.createElement('div');
  el.className = 'toast';
  el.innerHTML = `<svg class="ico"><use href="#${icon}"/></svg>${msg}`;
  document.getElementById('toasts').appendChild(el);
  requestAnimationFrame(()=>el.classList.add('show'));
  setTimeout(()=>{ el.classList.remove('show'); setTimeout(()=>el.remove(),300); }, 2200);
}
async function loadMenu(){
  const menuEl = document.getElementById('menu');
  menuEl.innerHTML = Array(3).fill('<div class="skeleton"></div>').join('');
  try{
    const res = await fetch(`${API_BASE}/api/menu`);
    MENU_DATA = await res.json();
  }catch(e){
    menuEl.innerHTML =
      `<div class="empty-state"><svg class="ico"><use href="#i-empty"/></svg>Бэкенд не отвечает.<br>Проверь, что сервер запущен, и обнови страницу.</div>`;
    return;
  }
  renderChips();
  renderMenu();
  updateHistoryDot();
}
function allCategories(){ return Object.keys(MENU_DATA.categories); }
function renderChips(){
  const cats = allCategories();
  const el = document.getElementById('chips');
  const chips = [`<div class="chip ${activeCategory==='__all__'?'active':''}" data-cat="__all__">Всё меню</div>`]
    .concat(cats.map(c => {
      const icoId = CAT_ICONS[c];
      const ico = icoId ? `<svg class="ico"><use href="#${icoId}"/></svg>` : '';
      return `<div class="chip ${activeCategory===c?'active':''}" data-cat="${c}">${ico}${c}</div>`;
    }));
  el.innerHTML = chips.join('');
  el.querySelectorAll('.chip').forEach(chip=>{
    chip.onclick = ()=>{
      tg?.HapticFeedback?.selectionChanged?.();
      activeCategory = chip.dataset.cat; renderChips(); renderMenu();
    };
  });
}
function itemsToShow(){
  const cats = allCategories();
  let list = activeCategory === '__all__' ? cats.flatMap(c=>MENU_DATA.categories[c].map(i=>({...i, __cat:c}))) : MENU_DATA.categories[activeCategory].map(i=>({...i, __cat:activeCategory}));
  if(showFavOnly) list = list.filter(i => favorites.has(i.id));
  return list;
}
function cartKeyFor(itemId, size, extras){ return `${itemId}:${size}:${[...extras].sort().join(',')}`; }
function renderMenu(){
  const items = itemsToShow();
  const el = document.getElementById('menu');
  if(items.length === 0){
    el.innerHTML = `<div class="empty-state"><svg class="ico"><use href="#i-star"/></svg>${showFavOnly ? 'Пока нет избранного —<br>нажми звёздочку на карточке товара' : 'Здесь пока пусто'}</div>`;
    return;
  }
  el.innerHTML = items.map(item => cardHTML(item)).join('');
  el.querySelectorAll('.card-photo img').forEach(img=>{
    if(img.complete) img.classList.add('loaded');
    else img.addEventListener('load', ()=>img.classList.add('loaded'), {once:true});
    img.addEventListener('error', ()=>{ img.style.display='none'; }, {once:true});
  });
  items.forEach(item=>{
    const card = el.querySelector(`[data-card="${item.id}"]`);
    const state = { size:'M', qty:1, extras:new Set() };
    const priceEl = card.querySelector('.price');
    const refreshPrice = ()=>{
      priceEl.textContent = `${(unitPrice(item, state.size, state.extras) * state.qty).toFixed(2)} BYN`;
    };
    refreshPrice();
    card.querySelector('.star-btn').onclick = (e)=>{
      e.stopPropagation();
      tg?.HapticFeedback?.impactOccurred?.('light');
      favorites.has(item.id) ? favorites.delete(item.id) : favorites.add(item.id);
      saveFavorites();
      card.querySelector('.star-btn').classList.toggle('active');
      if(showFavOnly) renderMenu();
    };
    card.querySelectorAll('.size-btn').forEach(btn=>{
      btn.onclick = ()=>{
        tg?.HapticFeedback?.selectionChanged?.();
        state.size = btn.dataset.size;
        card.querySelectorAll('.size-btn').forEach(b=>b.classList.toggle('active', b===btn));
        refreshPrice();
      };
    });
    card.querySelector('.dec').onclick = ()=>{
      tg?.HapticFeedback?.selectionChanged?.();
      state.qty = Math.max(1, state.qty-1); card.querySelector('.qty').textContent = state.qty;
      refreshPrice();
    };
    card.querySelector('.inc').onclick = ()=>{
      tg?.HapticFeedback?.selectionChanged?.();
      state.qty = Math.min(20, state.qty+1); card.querySelector('.qty').textContent = state.qty;
      refreshPrice();
    };
    card.querySelectorAll('.extra-pill').forEach(pill=>{
      pill.onclick = ()=>{
        tg?.HapticFeedback?.selectionChanged?.();
        const id = pill.dataset.extra;
        pill.classList.toggle('active');
        pill.classList.contains('active') ? state.extras.add(id) : state.extras.delete(id);
        refreshPrice();
      };
    });
    card.querySelector('.add-btn').onclick = ()=>{
      const key = cartKeyFor(item.id, state.size, state.extras);
      if(!cart[key]) cart[key] = { item, size:state.size, extras:[...state.extras], qty:0 };
      cart[key].qty += state.qty;
      tg?.HapticFeedback?.impactOccurred?.('medium');
      card.classList.remove('just-added'); void card.offsetWidth; card.classList.add('just-added');
      toast(`Добавлено: ${item.name} ×${state.qty}`, 'i-check');
      updateCartBar(true);
    };
  });
}
function cardHTML(item){
  const extrasHTML = Object.entries(MENU_DATA.extras).map(([id,e])=>
    `<div class="extra-pill" data-extra="${id}"><svg class="ico"><use href="#i-plus"/></svg>${e.name} · ${e.price.toFixed(2)}</div>`
  ).join('');
  const sizesHTML = MENU_DATA.sizes.map(s=>
    `<button class="size-btn ${s==='M'?'active':''}" data-size="${s}">${s}</button>`
  ).join('');
  const photo = photoFor(item, item.__cat);
  const isFav = favorites.has(item.id);
  const desc = item.description ? `<div class="desc">${item.description}</div>` : '';
  return `
  <div class="card" data-card="${item.id}">
    <div class="card-photo">
      <div class="fallback"><svg class="ico"><use href="#${CAT_ICONS[item.__cat]||'i-coffee'}"/></svg></div>
      <img loading="lazy" src="${photo}" alt="${item.name}">
      ${item.popular ? '<div class="badge"><svg class="ico"><use href="#i-fire"/></svg>ХИТ</div>' : ''}
      <button class="star-btn ${isFav?'active':''}" aria-label="Избранное">
        <svg class="ico"><use href="#i-star"/></svg>
      </button>
    </div>
    <div class="card-body">
      <div class="card-top">
        <h3>${item.name}</h3>
        <div class="price">${item.price.toFixed(2)} BYN</div>
      </div>
      ${desc}
      <div class="row">
        <div class="sizes">${sizesHTML}</div>
        <div class="stepper">
          <button class="dec" aria-label="Меньше"><svg class="ico"><use href="#i-minus"/></svg></button>
          <span class="qty">1</span>
          <button class="inc" aria-label="Больше"><svg class="ico"><use href="#i-plus"/></svg></button>
        </div>
      </div>
      <div class="extras">${extrasHTML}</div>
      <button class="add-btn"><svg class="ico"><use href="#i-bag"/></svg>Добавить в заказ</button>
    </div>
  </div>`;
}
function updateCartBar(bump=false){
  const entries = Object.values(cart).filter(c=>c.qty>0);
  const count = entries.reduce((s,c)=>s+c.qty,0);
  const bar = document.getElementById('cartBar');
  if(count===0){ bar.classList.remove('show'); return; }
  bar.classList.add('show');
  if(bump){ bar.classList.remove('bump'); void bar.offsetWidth; bar.classList.add('bump'); }
  document.getElementById('cartInfo').textContent = `${count} ${plural(count,'позиция','позиции','позиций')}`;
  document.getElementById('cartTotal').textContent = `~${estimateTotal(entries).toFixed(2)} BYN`;
}
function plural(n,one,few,many){
  const m10=n%10, m100=n%100;
  if(m10===1 && m100!==11) return one;
  if(m10>=2 && m10<=4 && (m100<10||m100>=20)) return few;
  return many;
}
const SIZE_MUL = {S:1,M:1.15,L:1.3};
function unitPrice(item, size, extras){
  const base = item.price * SIZE_MUL[size];
  const extrasSum = [...extras].reduce((s,id)=>s+MENU_DATA.extras[id].price,0);
  return base + extrasSum;
}
function estimateTotal(entries){
  return entries.reduce((sum,c)=>{
    return sum + unitPrice(c.item, c.size, new Set(c.extras)) * c.qty;
  },0);
}
document.getElementById('openSheet').onclick = openReceiptSheet;
document.getElementById('backdrop').onclick = closeSheet;
document.getElementById('favBtn').onclick = ()=>{
  tg?.HapticFeedback?.impactOccurred?.('light');
  showFavOnly = !showFavOnly;
  document.getElementById('favBtn').classList.toggle('on', showFavOnly);
  renderMenu();
};
document.getElementById('historyBtn').onclick = openHistorySheet;
function updateHistoryDot(){
  document.getElementById('historyDot').classList.toggle('show', history.length > 0);
}
function openReceiptSheet(){
  const entries = Object.values(cart).filter(c=>c.qty>0);
  const lines = entries.map((c,i)=>{
    const extrasTxt = c.extras.length ? ` (${c.extras.map(id=>MENU_DATA.extras[id].name).join(', ')})` : '';
    return `<div class="ticket-line" style="animation-delay:${i*0.05}s"><span>${c.qty}× ${c.item.name} [${c.size}]${extrasTxt}</span></div>`;
  }).join('');
  document.getElementById('sheetContent').innerHTML = `
    <div class="ticket-title"><svg class="ico"><use href="#i-receipt"/></svg>Чек · черновик</div>
    <div class="ticket-edge"></div>
    ${lines}
    <div class="ticket-total"><span>Итого (ориентир.)</span><span>~${estimateTotal(entries).toFixed(2)} BYN</span></div>
    <div class="field"><label>Имя</label><input id="custName" placeholder="Как к вам обращаться" value="${tg?.initDataUnsafe?.user?.first_name || ''}"></div>
    <div class="field"><label>Комментарий</label><textarea id="custComment" rows="2" placeholder="Без сахара, к 15:40..."></textarea></div>
    <button class="place-btn" id="placeOrderBtn"><svg class="ico"><use href="#i-check"/></svg>Оформить заказ</button>
  `;
  document.getElementById('placeOrderBtn').onclick = placeOrder;
  showSheet();
}
function showSheet(){
  document.getElementById('backdrop').classList.add('show');
  document.getElementById('sheet').classList.add('show');
}
function closeSheet(){
  document.getElementById('backdrop').classList.remove('show');
  document.getElementById('sheet').classList.remove('show');
  if(pollTimer) clearInterval(pollTimer);
}
async function placeOrder(){
  const entries = Object.values(cart).filter(c=>c.qty>0);
  const payload = {
    items: entries.map(c=>({item_id:c.item.id, qty:c.qty, size:c.size, extras:c.extras})),
    customer_name: document.getElementById('custName').value || 'Гость',
    comment: document.getElementById('custComment').value || null
  };
  const btn = document.getElementById('placeOrderBtn');
  btn.disabled = true; btn.innerHTML = `<svg class="ico"><use href="#i-clock"/></svg>Отправляем...`;
  try{
    const res = await fetch(`${API_BASE}/api/order`, {
      method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(payload)
    });
    if(!res.ok) throw new Error((await res.json()).detail || 'ошибка сервера');
    lastOrder = await res.json();
    history.unshift({
      order_id: lastOrder.order_id,
      items: entries.map(c=>({item_id:c.item.id, qty:c.qty, size:c.size, extras:c.extras, name:c.item.name})),
      total: lastOrder.total,
      created_at: lastOrder.created_at,
    });
    history.length = Math.min(history.length, 10);
    saveHistory(); updateHistoryDot();
    cart = {};
    updateCartBar();
    tg?.HapticFeedback?.notificationOccurred?.('success');
    toast('Заказ оформлен!','i-check');
    renderOrderStatus();
    pollTimer = setInterval(pollOrder, 4000);
  }catch(e){
    btn.disabled = false; btn.innerHTML = `<svg class="ico"><use href="#i-check"/></svg>Оформить заказ`;
    toast('Не получилось: ' + e.message, 'i-empty');
  }
}
const STEPS = ["Принят","Готовится","Готов к выдаче","Выдан"];
const STEP_ICONS = ["i-check","i-fire","i-bag","i-check"];
function renderOrderStatus(){
  const stepIdx = STEPS.indexOf(lastOrder.status);
  document.getElementById('sheetContent').innerHTML = `
    <div class="ticket-title"><svg class="ico"><use href="#i-receipt"/></svg>Заказ №${lastOrder.order_id}</div>
    <div class="ticket-edge"></div>
    ${lastOrder.items.map((i,idx)=>`<div class="ticket-line" style="animation-delay:${idx*0.05}s"><span>${i.qty}× ${i.name} [${i.size}]</span><span>${i.line_total.toFixed(2)}</span></div>`).join('')}
    <div class="ticket-total"><span>Итого</span><span>${lastOrder.total.toFixed(2)} BYN</span></div>
    <div class="status-track">${STEPS.map((_,i)=>`<div class="status-step ${i<=stepIdx?'on':''} ${i===stepIdx && stepIdx<3?'current':''}"></div>`).join('')}</div>
    <div class="status-label"><svg class="ico"><use href="#${STEP_ICONS[stepIdx]||'i-clock'}"/></svg>${lastOrder.status}</div>
    <div class="eta-line">≈ ${lastOrder.eta_min} мин с момента заказа</div>
  `;
}
async function pollOrder(){
  if(!lastOrder) return;
  const res = await fetch(`${API_BASE}/api/order/${lastOrder.order_id}`);
  if(!res.ok) return;
  const prevStatus = lastOrder.status;
  lastOrder = await res.json();
  if(lastOrder.status !== prevStatus) tg?.HapticFeedback?.notificationOccurred?.('success');
  renderOrderStatus();
  if(lastOrder.status === 'Выдан') clearInterval(pollTimer);
}
function openHistorySheet(){
  if(pollTimer) clearInterval(pollTimer);
  if(history.length === 0){
    document.getElementById('sheetContent').innerHTML = `
      <div class="ticket-title"><svg class="ico"><use href="#i-receipt"/></svg>Мои заказы</div>
      <div class="ticket-edge"></div>
      <div style="text-align:center;padding:32px 12px;color:#7a5a3a;">
        <svg class="ico" style="font-size:36px;display:block;margin:0 auto 10px;"><use href="#i-empty"/></svg>
        Заказов пока не было
      </div>`;
    showSheet(); return;
  }
  document.getElementById('sheetContent').innerHTML = `
    <div class="ticket-title"><svg class="ico"><use href="#i-receipt"/></svg>Мои заказы</div>
    <div class="ticket-edge"></div>
    ${history.map(h => `
      <div class="history-item">
        <div class="history-top"><span>№${h.order_id}</span><span>${h.total.toFixed(2)} BYN</span></div>
        <div class="history-items">${h.items.map(i=>`${i.qty}× ${i.name} [${i.size}]`).join(', ')}</div>
        <button class="reorder-btn" data-oid="${h.order_id}"><svg class="ico"><use href="#i-refresh"/></svg>Заказать снова</button>
      </div>`).join('')}
  `;
  document.querySelectorAll('.reorder-btn').forEach(btn=>{
    btn.onclick = ()=>{
      const h = history.find(x => x.order_id == btn.dataset.oid);
      h.items.forEach(i=>{
        const menuItem = Object.values(MENU_DATA.categories).flat().find(m=>m.id===i.item_id);
        if(!menuItem) return;
        const key = cartKeyFor(i.item_id, i.size, i.extras);
        if(!cart[key]) cart[key] = { item: menuItem, size: i.size, extras: i.extras, qty: 0 };
        cart[key].qty += i.qty;
      });
      tg?.HapticFeedback?.notificationOccurred?.('success');
      updateCartBar(true);
      toast('Товары добавлены в корзину','i-bag');
      closeSheet();
    };
  });
  showSheet();
}
loadMenu();
