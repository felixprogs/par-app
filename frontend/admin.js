const STATUS_IDX = {"Принят":0, "Готовится":1, "Готов к выдаче":2, "Выдан":3};
const STATUS_ICON = ["i-check","i-fire","i-bag","i-check"];
const NEXT_LABEL = ["В готовку","Готов","Выдать","Выдан"];
let currentFilter = 'active';
document.querySelectorAll('.filter-chip').forEach(chip=>{
  chip.onclick = ()=>{
    document.querySelectorAll('.filter-chip').forEach(c=>c.classList.remove('active'));
    chip.classList.add('active');
    currentFilter = chip.dataset.f;
    load();
  };
});
async function load(){
  let orders;
  try{
    const res = await fetch('/api/orders');
    orders = await res.json();
  }catch(e){
    document.getElementById('grid').innerHTML = `
      <div class="empty">
        <svg class="ico"><use href="#i-empty"/></svg>
        <div class="empty-title">Нет соединения</div>
        <div>Проверь, что сервер запущен</div>
      </div>`;
    return;
  }
  const counts = {received:0, preparing:0, ready:0, done:0};
  orders.forEach(o=>{
    const idx = STATUS_IDX[o.status];
    if(idx===0) counts.received++;
    else if(idx===1) counts.preparing++;
    else if(idx===2) counts.ready++;
    else counts.done++;
  });
  const active = counts.received + counts.preparing + counts.ready;
  document.getElementById('count').textContent = active;
  document.getElementById('st-received').textContent = counts.received;
  document.getElementById('st-preparing').textContent = counts.preparing;
  document.getElementById('st-ready').textContent = counts.ready;
  document.getElementById('f-active').textContent = active;
  document.getElementById('f-received').textContent = counts.received;
  document.getElementById('f-preparing').textContent = counts.preparing;
  document.getElementById('f-ready').textContent = counts.ready;
  document.getElementById('f-all').textContent = orders.length;
  const filtered = orders.filter(o=>{
    const idx = STATUS_IDX[o.status];
    if(currentFilter==='all') return true;
    if(currentFilter==='active') return idx<3;
    if(currentFilter==='received') return idx===0;
    if(currentFilter==='preparing') return idx===1;
    if(currentFilter==='ready') return idx===2;
    return true;
  });
  const grid = document.getElementById('grid');
  if(filtered.length === 0){
    grid.innerHTML = `
      <div class="empty">
        <svg class="ico"><use href="#i-empty"/></svg>
        <div class="empty-title">Пусто</div>
        <div>Заказов по этому фильтру нет</div>
      </div>`;
    return;
  }
  grid.innerHTML = filtered.map(o => {
    const idx = STATUS_IDX[o.status];
    const ageMin = Math.floor((Date.now()/1000 - o.created_at) / 60);
    const aged = idx<3 && ageMin >= o.eta_min;
    return `
    <div class="order st-${idx} ${aged?'aged':''}">
      <div class="order-top">
        <span class="oid">№${o.order_id}</span>
        <span class="status-pill"><span class="dot"></span>${o.status}</span>
      </div>
      <div class="customer">
        <svg class="ico"><use href="#i-user"/></svg>
        <span class="name">${o.customer_name}</span>
        <span class="sep">·</span>
        <span>${ageMin} мин назад</span>
      </div>
      <div class="eta"><svg class="ico"><use href="#i-clock"/></svg>ETA ≈ ${o.eta_min} мин</div>
      <div class="items">${o.items.join('<br>')}</div>
      ${o.comment ? `<div class="comment">«${o.comment}»</div>` : ''}
      <div class="foot">
        <span class="total">${o.total.toFixed(2)} BYN</span>
        <button class="advance-btn" data-oid="${o.order_id}" ${idx>=3?'disabled':''}>
          ${idx>=3
            ? `<svg class="ico"><use href="#i-check"/></svg>Выдан`
            : `${NEXT_LABEL[idx]} <svg class="ico"><use href="#i-arrow-right"/></svg>`}
        </button>
      </div>
    </div>`;
  }).join('');
  grid.querySelectorAll('.advance-btn:not(:disabled)').forEach(btn=>{
    btn.onclick = async ()=>{
      btn.disabled = true;
      await fetch(`/api/order/${btn.dataset.oid}/advance`, {method:'POST'});
      load();
    };
  });
}
load();
setInterval(load, 4000);
