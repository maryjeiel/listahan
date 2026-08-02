'use strict';

/* ============ constants & tiny helpers ============ */
const KEY = 'listahan.v1';
const UNITS = ['piece', 'pack', 'sachet', 'bottle', 'kilo'];
const EPS = 0.005;
const $ = s => document.querySelector(s);

function uid() {
  try { if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID(); } catch (e) {}
  return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
}
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}
function num(v) {
  const n = parseFloat(String(v).trim().replace(',', '.'));
  return isFinite(n) ? n : NaN;
}
function r2(n) { return Math.round(Number((n * 100).toFixed(4))) / 100; }
function m2(n) { return r2(n).toFixed(2); }
function peso(n) {
  n = r2(n);
  const neg = n < 0;
  const v = Math.abs(n).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return (neg ? '-' : '') + '\u20B1' + v;
}
function qtyFmt(n) { return Number.isInteger(n) ? String(n) : String(r2(n)); }
function localYMD(iso) {
  const d = new Date(iso);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function monthKey(iso) { return localYMD(iso).slice(0, 7); }
function nowIso() { return new Date().toISOString(); }
function nowMonth() { return monthKey(nowIso()); }
function monthLabel(mk) {
  const [y, m] = mk.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('en-PH', { month: 'long', year: 'numeric' });
}
function monthShift(mk, delta) {
  const [y, m] = mk.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
}
function monthBounds(mk) {
  const [y, m] = mk.split('-').map(Number);
  const mm = String(m).padStart(2, '0');
  const last = new Date(y, m, 0).getDate();
  return { from: y + '-' + mm + '-01', to: y + '-' + mm + '-' + String(last).padStart(2, '0') };
}
function fmtDateY(iso) {
  return new Date(iso).toLocaleDateString('en-PH', { year: 'numeric', month: 'short', day: 'numeric' });
}
const byName = (a, b) => a.name.localeCompare(b.name);
const byDateAsc = (a, b) => (a.date < b.date ? -1 : 1);

/* ============ storage ============ */
function blankDb() {
  return {
    version: 1,
    products: [], sales: [], restocks: [], customers: [], payments: [],
    settings: { storeName: '', lowStock: 3 }
  };
}
function normalizeDb(d) {
  if (!d || typeof d !== 'object' || d.version !== 1) return null;
  const b = blankDb();
  for (const k of ['products', 'sales', 'restocks', 'customers', 'payments']) {
    b[k] = Array.isArray(d[k]) ? d[k] : [];
  }
  const s = (d.settings && typeof d.settings === 'object') ? d.settings : {};
  b.settings.storeName = typeof s.storeName === 'string' ? s.storeName : '';
  const low = Number(s.lowStock);
  b.settings.lowStock = (isFinite(low) && low >= 0) ? low : 3;
  return b;
}
function loadDb() {
  let raw = null;
  try { raw = localStorage.getItem(KEY); } catch (e) {}
  if (!raw) return { db: blankDb(), corrupt: false };
  try {
    const d = normalizeDb(JSON.parse(raw));
    if (d) return { db: d, corrupt: false };
  } catch (e) {}
  try { localStorage.setItem(KEY + '.unreadable-' + Date.now(), raw); } catch (e) {}
  return { db: blankDb(), corrupt: true };
}
function saveDb() {
  try { localStorage.setItem(KEY, JSON.stringify(db)); }
  catch (e) { toast('Could not save. Phone storage may be full. Download a backup in Settings, then free some space.'); }
}

/* ============ state ============ */
let db = blankDb();
let ui = null;

/* ============ domain operations (no DOM) ============ */
function byId(arr, id) { return arr.find(x => x.id === id); }
function activeProducts() { return db.products.filter(p => !p.archived); }
function productName(id) { const p = byId(db.products, id); return p ? p.name : ''; }
function customerName(id) { const c = byId(db.customers, id); return c ? c.name : ''; }

function addProduct(o) {
  const p = {
    id: uid(), name: o.name, unit: o.unit, cost: o.cost, price: o.price,
    stock: o.stock || 0, createdAt: nowIso(), archived: false
  };
  db.products.push(p);
  return p;
}
function updateProduct(id, o) {
  const p = byId(db.products, id);
  if (!p) return null;
  Object.assign(p, o);
  return p;
}
function applySale(lines, paid, customerId) {
  const items = [];
  for (const l of lines) {
    const p = byId(db.products, l.productId);
    if (!p || !(l.qty > 0)) continue;
    items.push({ productId: p.id, name: p.name, qty: l.qty, price: p.price, cost: p.cost });
  }
  if (!items.length) return null;
  let under = false;
  for (const it of items) {
    const p = byId(db.products, it.productId);
    p.stock -= it.qty;
    if (p.stock < 0) under = true;
  }
  const total = items.reduce((s, i) => s + i.price * i.qty, 0);
  const sale = {
    id: uid(), date: nowIso(), items, total,
    paid: !!paid, customerId: paid ? null : (customerId || null), note: ''
  };
  db.sales.push(sale);
  return { sale, under };
}
function undoSaleById(id) {
  const i = db.sales.findIndex(s => s.id === id);
  if (i < 0) return false;
  for (const it of db.sales[i].items) {
    const p = byId(db.products, it.productId);
    if (p) p.stock += it.qty;
  }
  db.sales.splice(i, 1);
  return true;
}
function applyRestock(productId, qty, cost, updateCost) {
  const p = byId(db.products, productId);
  if (!p) return null;
  p.stock += qty;
  if (updateCost) p.cost = cost;
  const r = { id: uid(), date: nowIso(), productId, qty, cost, total: qty * cost, note: '' };
  db.restocks.push(r);
  return r;
}
function addCustomer(name, phone) {
  const c = { id: uid(), name, phone: phone || '', createdAt: nowIso() };
  db.customers.push(c);
  return c;
}
function applyPayment(customerId, amount) {
  const p = { id: uid(), date: nowIso(), customerId, amount, note: '' };
  db.payments.push(p);
  return p;
}

/* ============ utang math ============ */
function customerBalance(cid) {
  let owed = 0, paid = 0;
  for (const s of db.sales) if (!s.paid && s.customerId === cid) owed += s.total;
  for (const p of db.payments) if (p.customerId === cid) paid += p.amount;
  return owed - paid;
}
function oldestUnpaidDate(cid) {
  const sales = db.sales.filter(s => !s.paid && s.customerId === cid).sort(byDateAsc);
  let credit = db.payments.filter(p => p.customerId === cid).reduce((s, p) => s + p.amount, 0);
  for (const s of sales) {
    if (credit >= s.total - EPS) credit -= s.total;
    else return s.date;
  }
  return null;
}
function totalUtang() {
  return db.customers.reduce((s, c) => { const b = customerBalance(c.id); return s + (b > EPS ? b : 0); }, 0);
}
function utangCustomers() {
  return db.customers
    .map(c => ({ c, bal: customerBalance(c.id) }))
    .filter(x => x.bal > EPS)
    .sort((a, b) => b.bal - a.bal);
}

/* ============ month math (always from raw entries) ============ */
function salesInMonth(mk) { return db.sales.filter(s => monthKey(s.date) === mk); }
function monthStats(mk) {
  let gross = 0, total = 0, cogs = 0, utangAdded = 0, cashSales = 0;
  for (const s of salesInMonth(mk)) {
    total += s.total;
    for (const it of s.items) {
      gross += (it.price - it.cost) * it.qty;
      cogs += it.cost * it.qty;
    }
    if (s.paid) cashSales += s.total; else utangAdded += s.total;
  }
  const paymentsIn = db.payments
    .filter(p => monthKey(p.date) === mk)
    .reduce((s, p) => s + p.amount, 0);
  return { gross, total, cogs, utangAdded, cashIn: cashSales + paymentsIn };
}
function unitsSoldIn(mk, pid) {
  let n = 0;
  for (const s of salesInMonth(mk)) for (const it of s.items) if (it.productId === pid) n += it.qty;
  return n;
}
/* Walk backwards from current stock. For the current month this is exactly
   stock_now - restocked_in_month + sold_in_month. For past months it also
   walks back through everything after that month, so history stays right. */
function stockAtMonthStart(pid, mk) {
  const p = byId(db.products, pid);
  if (!p) return 0;
  let st = p.stock;
  for (const r of db.restocks) if (r.productId === pid && monthKey(r.date) >= mk) st -= r.qty;
  for (const s of db.sales) for (const it of s.items) if (it.productId === pid && monthKey(s.date) >= mk) st += it.qty;
  return st;
}
function stockAtMonthEnd(pid, mk) {
  const p = byId(db.products, pid);
  if (!p) return 0;
  let st = p.stock;
  for (const r of db.restocks) if (r.productId === pid && monthKey(r.date) > mk) st -= r.qty;
  for (const s of db.sales) for (const it of s.items) if (it.productId === pid && monthKey(s.date) > mk) st += it.qty;
  return st;
}
function turnover(mk) {
  const ids = new Set();
  for (const s of salesInMonth(mk)) for (const it of s.items) ids.add(it.productId);
  const rows = [];
  for (const pid of ids) {
    const sold = unitsSoldIn(mk, pid);
    const avg = (stockAtMonthStart(pid, mk) + stockAtMonthEnd(pid, mk)) / 2;
    const p = byId(db.products, pid);
    let name = p ? p.name : '';
    if (!name) {
      for (const s of salesInMonth(mk)) for (const it of s.items) if (it.productId === pid) name = it.name;
    }
    rows.push({ pid, name, sold, avg, rate: avg > 0 ? sold / avg : null });
  }
  return rows;
}

/* ============ CSV & downloads ============ */
function csvCell(v) {
  v = (v == null) ? '' : String(v);
  return /[",\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
}
function toCsv(rows) {
  return '\uFEFF' + rows.map(r => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
function inRange(iso, rng) {
  if (!rng) return true;
  const d = localYMD(iso);
  return d >= rng.from && d <= rng.to;
}
function rangeTag(rng) {
  if (!rng) return 'all';
  const mb = monthBounds(rng.from.slice(0, 7));
  if (rng.from === mb.from && rng.to === mb.to) return rng.from.slice(0, 7);
  return rng.from + '_' + rng.to;
}
function titleRow(section, rng) {
  const range = rng ? rangeTag(rng) : 'all time';
  return [(db.settings.storeName || 'Listahan') + ' \u00B7 ' + section + ' \u00B7 ' + range];
}
function salesCsv(rng) {
  const rows = [titleRow('Tinda (sales)', rng),
    ['Date', 'Product', 'Qty', 'Price', 'Puhunan', 'Total', 'Kita', 'Cash or Utang', 'Customer']];
  for (const s of db.sales.filter(x => inRange(x.date, rng)).sort(byDateAsc)) {
    for (const it of s.items) {
      rows.push([
        localYMD(s.date), it.name, qtyFmt(it.qty), m2(it.price), m2(it.cost),
        m2(it.price * it.qty), m2((it.price - it.cost) * it.qty),
        s.paid ? 'Cash' : 'Utang', s.paid ? '' : customerName(s.customerId)
      ]);
    }
  }
  return rows;
}
function restocksCsv(rng) {
  const rows = [titleRow('Restocks', rng),
    ['Date', 'Product', 'Qty', 'Puhunan per unit', 'Total']];
  for (const r of db.restocks.filter(x => inRange(x.date, rng)).sort(byDateAsc)) {
    rows.push([localYMD(r.date), productName(r.productId), qtyFmt(r.qty), m2(r.cost), m2(r.total)]);
  }
  return rows;
}
function utangCsv() {
  const rows = [titleRow('Utang', null), ['Customer', 'Phone', 'Total owed', 'Oldest unpaid']];
  for (const { c, bal } of utangCustomers()) {
    const od = oldestUnpaidDate(c.id);
    rows.push([c.name, c.phone || '', m2(bal), od ? localYMD(od) : '']);
  }
  return rows;
}
function productsCsv() {
  const rows = [titleRow('Paninda (products)', null),
    ['Name', 'Unit', 'Puhunan', 'Price', 'Stock', 'Stock value']];
  for (const p of activeProducts().slice().sort(byName)) {
    rows.push([p.name, p.unit, m2(p.cost), m2(p.price), qtyFmt(p.stock), m2(p.stock * p.cost)]);
  }
  return rows;
}
function monthlyCsv(rng) {
  const set = new Set();
  for (const s of db.sales) set.add(monthKey(s.date));
  for (const p of db.payments) set.add(monthKey(p.date));
  let months = [...set].sort();
  if (rng) months = months.filter(m => m >= rng.from.slice(0, 7) && m <= rng.to.slice(0, 7));
  const rows = [titleRow('Monthly summary', rng),
    ['Month', 'Sales', 'Puhunan', 'Kita', 'Cash in', 'Utang added']];
  for (const m of months) {
    const st = monthStats(m);
    rows.push([m, m2(st.total), m2(st.cogs), m2(st.gross), m2(st.cashIn), m2(st.utangAdded)]);
  }
  return rows;
}
function downloadFile(name, text, type) {
  const blob = new Blob([text], { type: type || 'text/plain' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/* ============ toast, sheet, confirm ============ */
let toastTimer = null;
function toast(msg, opts) {
  const host = $('#toastHost');
  host.innerHTML = '';
  const el = document.createElement('div');
  el.className = 'toast';
  const span = document.createElement('span');
  span.textContent = msg;
  el.appendChild(span);
  if (opts && opts.undo) {
    const b = document.createElement('button');
    b.className = 'toast-undo';
    b.textContent = 'Undo';
    b.onclick = undoLastSale;
    el.appendChild(b);
  }
  host.appendChild(el);
  requestAnimationFrame(() => el.classList.add('show'));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.classList.remove('show');
    setTimeout(() => { if (el.parentNode) el.remove(); }, 250);
    if (opts && opts.undo) ui.undo = null;
  }, opts && opts.undo ? 10000 : 3500);
}
function sheet(html) {
  const host = $('#sheetHost');
  host.innerHTML = '<div class="backdrop"></div><div class="sheet" role="dialog" aria-modal="true">' + html + '</div>';
  host.querySelector('.backdrop').onclick = closeSheet;
  const s = host.querySelector('.sheet');
  requestAnimationFrame(() => s.classList.add('show'));
  return s;
}
function closeSheet() { $('#sheetHost').innerHTML = ''; }
function confirmSheet(o) {
  const s = sheet(
    '<h2>' + esc(o.title) + '</h2>' +
    (o.body ? '<p class="muted">' + esc(o.body) + '</p>' : '') +
    (o.requireText
      ? '<label class="fld"><span>Type ' + esc(o.requireText) + ' to continue</span>' +
        '<input id="cfText" autocomplete="off" autocapitalize="characters"></label>'
      : '') +
    '<div class="row">' +
    '<button class="btn" id="cfNo" type="button">Cancel</button>' +
    '<button class="btn ' + (o.danger ? 'danger-ghost' : 'primary') + '" id="cfYes" type="button"' +
    (o.requireText ? ' disabled' : '') + '>' + esc(o.okLabel || 'OK') + '</button>' +
    '</div>'
  );
  if (o.requireText) {
    s.querySelector('#cfText').oninput = e => {
      s.querySelector('#cfYes').disabled = e.target.value.trim().toUpperCase() !== o.requireText;
    };
  }
  s.querySelector('#cfNo').onclick = closeSheet;
  s.querySelector('#cfYes').onclick = () => { closeSheet(); o.onOk(); };
}

/* ============ undo ============ */
function setUndo(saleId) { ui.undo = { saleId }; }
function undoLastSale() {
  if (!ui.undo) return;
  const id = ui.undo.saleId;
  ui.undo = null;
  clearTimeout(toastTimer);
  $('#toastHost').innerHTML = '';
  if (undoSaleById(id)) {
    saveDb();
    toast('Sale removed. Stock put back.');
    render();
  }
}

/* ============ render root ============ */
const TABS = [['tinda', 'Tinda'], ['paninda', 'Paninda'], ['utang', 'Utang'], ['kita', 'Kita'], ['settings', 'Settings']];
function go(tab) { ui.tab = tab; render(); }
function render() {
  $('#storeTitle').textContent = db.settings.storeName || 'Listahan';
  for (const b of $('#tabs').children) b.classList.toggle('on', b.dataset.tab === ui.tab);
  const scr = $('#screen');
  scr.innerHTML = '';
  const views = { tinda: renderTinda, paninda: renderPaninda, utang: renderUtang, kita: renderKita, settings: renderSettings };
  views[ui.tab](scr);
  drawCart();
  window.scrollTo(0, 0);
}

/* ============ Tinda ============ */
function renderTinda(scr) {
  scr.innerHTML =
    '<div class="search"><input id="q" type="search" placeholder="Search paninda" autocomplete="off" value="' + esc(ui.search) + '"></div>' +
    '<div id="grid" class="grid"></div>';
  $('#q').addEventListener('input', e => { ui.search = e.target.value; drawGrid(); });
  drawGrid();
}
function drawGrid() {
  const grid = $('#grid');
  if (!grid) return;
  if (!activeProducts().length) {
    grid.innerHTML =
      '<div class="empty" style="grid-column:1/-1">' +
      '<p><b>No paninda yet.</b></p>' +
      '<p class="muted">Add your first product so you can start recording sales.</p>' +
      '<button class="btn primary" id="firstAdd" type="button">Add product</button></div>';
    $('#firstAdd').onclick = () => { ui.pForm = { mode: 'add' }; go('paninda'); };
    return;
  }
  const q = ui.search.trim().toLowerCase();
  const items = activeProducts().filter(p => !q || p.name.toLowerCase().includes(q)).sort(byName);
  if (!items.length) {
    grid.innerHTML = '<div class="empty" style="grid-column:1/-1"><p class="muted">No paninda named "' + esc(ui.search.trim()) + '". Check the spelling or add it in Paninda.</p></div>';
    return;
  }
  grid.innerHTML = items.map(p => {
    const cls = p.stock < 0 ? 'negs' : (p.stock <= db.settings.lowStock ? 'low' : '');
    return '<button class="prod" type="button" data-id="' + p.id + '">' +
      '<span class="pname">' + esc(p.name) + '</span>' +
      '<span class="pprice">' + peso(p.price) + '</span>' +
      '<span class="pstock ' + cls + '">Stock ' + qtyFmt(p.stock) + '</span>' +
      '</button>';
  }).join('');
  grid.querySelectorAll('.prod').forEach(b => { b.onclick = () => addToCart(b.dataset.id); });
}
function addToCart(id) {
  ui.cart.set(id, (ui.cart.get(id) || 0) + 1);
  drawCart();
}
function decCart(id) {
  const n = (ui.cart.get(id) || 0) - 1;
  if (n <= 0) ui.cart.delete(id); else ui.cart.set(id, n);
  drawCart();
}
function cartTotal() {
  let t = 0;
  for (const [id, q] of ui.cart) {
    const p = byId(db.products, id);
    if (p) t += p.price * q;
  }
  return t;
}
function drawCart() {
  const bar = $('#cartBar');
  const inner = $('#cartInner');
  if (!ui.cart.size || ui.tab !== 'tinda') {
    bar.hidden = true;
    inner.innerHTML = '';
    document.documentElement.style.setProperty('--cartH', '0px');
    return;
  }
  bar.hidden = false;
  const lines = [];
  for (const [id, q] of ui.cart) {
    const p = byId(db.products, id);
    if (p) lines.push({ id, q, name: p.name, line: p.price * q });
  }
  inner.innerHTML =
    '<div class="cart-lines">' + lines.map(l =>
      '<div class="cline">' +
      '<span class="cname">' + esc(l.name) + '</span>' +
      '<span class="cqty">' +
      '<button class="step" type="button" data-a="dec" data-id="' + l.id + '" aria-label="Less ' + esc(l.name) + '">\u2212</button>' +
      '<b>' + qtyFmt(l.q) + '</b>' +
      '<button class="step" type="button" data-a="inc" data-id="' + l.id + '" aria-label="More ' + esc(l.name) + '">+</button>' +
      '</span>' +
      '<span class="csum">' + peso(l.line) + '</span>' +
      '</div>').join('') + '</div>' +
    '<div class="cart-foot">' +
    '<button class="btn ghost" id="cartClear" type="button">Clear</button>' +
    '<div class="ctotal"><span class="muted">Total</span><b>' + peso(cartTotal()) + '</b></div>' +
    '</div>' +
    '<div class="cart-pay">' +
    '<button class="btn primary" id="payCash" type="button">Cash</button>' +
    '<button class="btn" id="payUtang" type="button">Utang</button>' +
    '</div>';
  inner.querySelectorAll('.step').forEach(b => {
    b.onclick = () => (b.dataset.a === 'inc' ? addToCart(b.dataset.id) : decCart(b.dataset.id));
  });
  $('#cartClear').onclick = () => { ui.cart.clear(); drawCart(); };
  $('#payCash').onclick = () => finishSale(true, null);
  $('#payUtang').onclick = openUtangPicker;
  document.documentElement.style.setProperty('--cartH', bar.offsetHeight + 'px');
}
function finishSale(paid, customerId) {
  const lines = [...ui.cart.entries()].map(([productId, qty]) => ({ productId, qty }));
  const res = applySale(lines, paid, customerId);
  if (!res) { toast('Nothing in the sale yet. Tap a product first.'); return; }
  saveDb();
  ui.cart.clear();
  setUndo(res.sale.id);
  const who = paid ? '' : ' as utang for ' + customerName(customerId);
  const warn = res.under ? ' Stock went below zero on an item. Recount it in Paninda.' : '';
  toast('Saved ' + peso(res.sale.total) + who + '.' + warn, { undo: true });
  render();
}
function openUtangPicker() {
  if (!ui.cart.size) return;
  const s = sheet(
    '<h2>Utang for who?</h2>' +
    '<input id="cq" class="search-in" type="search" placeholder="Search or type a new name" autocomplete="off">' +
    '<div id="clist" class="clist"></div>' +
    '<button class="btn primary big" id="cNew" type="button" hidden></button>'
  );
  const input = s.querySelector('#cq');
  const draw = () => {
    const qRaw = input.value.trim();
    const q = qRaw.toLowerCase();
    const hits = db.customers.filter(c => c.name.toLowerCase().includes(q)).sort(byName);
    s.querySelector('#clist').innerHTML = hits.length
      ? hits.map(c => {
          const b = customerBalance(c.id);
          return '<button class="crow" type="button" data-id="' + c.id + '">' +
            '<span>' + esc(c.name) + '</span>' +
            '<span class="muted">' + (b > EPS ? peso(b) : '') + '</span></button>';
        }).join('')
      : '<p class="muted small">No customer with that name yet.</p>';
    s.querySelectorAll('.crow').forEach(b => {
      b.onclick = () => { closeSheet(); finishSale(false, b.dataset.id); };
    });
    const btn = s.querySelector('#cNew');
    if (qRaw && !hits.some(c => c.name.toLowerCase() === q)) {
      btn.hidden = false;
      btn.textContent = 'Save utang for "' + qRaw + '"';
      btn.onclick = () => {
        const c = addCustomer(qRaw, '');
        closeSheet();
        finishSale(false, c.id);
      };
    } else btn.hidden = true;
  };
  input.addEventListener('input', draw);
  draw();
  input.focus();
}

/* ============ Paninda ============ */
function renderPaninda(scr) {
  if (ui.pForm) {
    const p = ui.pForm.id ? byId(db.products, ui.pForm.id) : null;
    if (ui.pForm.mode === 'restock') return renderRestockForm(scr, p);
    return renderProductForm(scr, p);
  }
  const act = activeProducts().sort(byName);
  const arch = db.products.filter(p => p.archived).sort(byName);
  scr.innerHTML =
    '<div class="bar"><h2>Paninda</h2><button class="btn primary" id="pAdd" type="button">Add product</button></div>' +
    (act.length
      ? '<div class="plist">' + act.map(p => {
          const cls = p.stock < 0 ? 'negs' : (p.stock <= db.settings.lowStock ? 'low' : '');
          const tag = p.stock < 0 ? ' \u00B7 recount' : (p.stock <= db.settings.lowStock ? ' \u00B7 low' : '');
          return '<div class="prow">' +
            '<div class="pmain"><b>' + esc(p.name) + '</b>' +
            '<span class="muted small">' + peso(p.price) + ' \u00B7 Puhunan ' + peso(p.cost) + ' \u00B7 per ' + esc(p.unit) + '</span></div>' +
            '<div class="pside"><span class="stockn ' + cls + '">' + qtyFmt(p.stock) + '</span>' +
            '<span class="muted small">stock' + tag + '</span></div>' +
            '<div class="pacts">' +
            '<button class="btn small" type="button" data-a="restock" data-id="' + p.id + '">Restock</button>' +
            '<button class="btn small" type="button" data-a="edit" data-id="' + p.id + '">Edit</button>' +
            '</div></div>';
        }).join('') + '</div>'
      : '<div class="empty"><p><b>No paninda yet.</b></p>' +
        '<p class="muted">Add your first product to start.</p>' +
        '<button class="btn primary" id="pAdd2" type="button">Add product</button></div>') +
    (arch.length
      ? '<details class="arch"><summary>Hidden from sale screen (' + arch.length + ')</summary>' +
        arch.map(p =>
          '<div class="archrow"><span>' + esc(p.name) + '</span>' +
          '<button class="btn small" type="button" data-a="edit" data-id="' + p.id + '">Edit</button></div>'
        ).join('') + '</details>'
      : '');
  const open = f => { ui.pForm = f; render(); };
  const add = () => open({ mode: 'add' });
  $('#pAdd').onclick = add;
  const p2 = $('#pAdd2');
  if (p2) p2.onclick = add;
  scr.querySelectorAll('[data-a]').forEach(b => {
    b.onclick = () => open({ mode: b.dataset.a, id: b.dataset.id });
  });
}
function renderProductForm(scr, p) {
  scr.innerHTML =
    '<div class="bar"><button class="btn ghost" id="back" type="button">\u2039 Back</button><h2>' + (p ? 'Edit product' : 'Add product') + '</h2><span></span></div>' +
    '<form id="pf" class="form" novalidate>' +
    '<label class="fld"><span>Name</span><input name="name" autocomplete="off" value="' + esc(p ? p.name : '') + '"></label>' +
    '<label class="fld"><span>Unit</span><select name="unit">' +
    UNITS.map(u => '<option' + (p && p.unit === u ? ' selected' : '') + '>' + u + '</option>').join('') +
    '</select></label>' +
    '<label class="fld"><span>Puhunan per unit</span><input name="cost" type="number" inputmode="decimal" step="any" min="0" value="' + (p ? p.cost : '') + '"></label>' +
    '<label class="fld"><span>Selling price</span><input name="price" type="number" inputmode="decimal" step="any" min="0" value="' + (p ? p.price : '') + '"></label>' +
    '<label class="fld"><span>' + (p ? 'Stock (change only after a recount)' : 'Starting stock') + '</span><input name="stock" type="number" inputmode="decimal" step="any" value="' + (p ? p.stock : '0') + '"></label>' +
    '<p id="perr" class="err" hidden></p>' +
    '<button class="btn primary big" type="submit">' + (p ? 'Save changes' : 'Save product') + '</button>' +
    '</form>' +
    (p ? (p.archived
      ? '<button class="btn big" id="unarch" type="button" style="margin-top:10px">Show on sale screen again</button>'
      : '<button class="btn big danger-ghost" id="arch" type="button" style="margin-top:10px">Hide from sale screen</button>')
      : '');
  $('#back').onclick = () => { ui.pForm = null; render(); };
  $('#pf').onsubmit = e => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const name = String(fd.get('name') || '').trim();
    const unit = String(fd.get('unit'));
    const cost = num(fd.get('cost'));
    const price = num(fd.get('price'));
    const stock = num(fd.get('stock'));
    const err = $('#perr');
    const fail = m => { err.hidden = false; err.textContent = m; };
    if (!name) return fail('Enter a name.');
    if (!(cost >= 0)) return fail('Enter the puhunan per unit, 0 or more.');
    if (!(price >= 0)) return fail('Enter the selling price, 0 or more.');
    if (!isFinite(stock)) return fail('Enter the stock as a number.');
    const doSave = () => {
      if (p) {
        updateProduct(p.id, { name, unit, cost, price, stock });
        toast('Product saved. Past sales keep their old price and puhunan.');
      } else {
        addProduct({ name, unit, cost, price, stock });
        toast('Product saved.');
      }
      saveDb();
      ui.pForm = null;
      render();
    };
    if (price < cost - EPS) {
      confirmSheet({
        title: 'Price is below puhunan',
        body: 'You will lose ' + peso(cost - price) + ' on every ' + unit + ' sold. Save anyway?',
        okLabel: 'Save anyway',
        onOk: doSave
      });
    } else doSave();
  };
  if (p) {
    const arch = $('#arch');
    if (arch) arch.onclick = () => confirmSheet({
      title: 'Hide ' + p.name + '?',
      body: 'It disappears from the sale screen. Its sales and numbers stay in the records.',
      okLabel: 'Hide',
      onOk: () => { p.archived = true; saveDb(); ui.pForm = null; toast('Hidden from the sale screen.'); render(); }
    });
    const un = $('#unarch');
    if (un) un.onclick = () => { p.archived = false; saveDb(); ui.pForm = null; toast('Back on the sale screen.'); render(); };
  }
}
function renderRestockForm(scr, p) {
  if (!p) { ui.pForm = null; return render(); }
  scr.innerHTML =
    '<div class="bar"><button class="btn ghost" id="back" type="button">\u2039 Back</button><h2>Restock</h2><span></span></div>' +
    '<div class="card"><b>' + esc(p.name) + '</b><br>' +
    '<span class="muted small">Stock now ' + qtyFmt(p.stock) + ' \u00B7 Puhunan ' + peso(p.cost) + ' per ' + esc(p.unit) + '</span></div>' +
    '<form id="rf" class="form" novalidate>' +
    '<label class="fld"><span>Quantity added</span><input name="qty" type="number" inputmode="decimal" step="any" min="0" autocomplete="off"></label>' +
    '<label class="fld"><span>Puhunan per unit for this restock</span><input name="cost" type="number" inputmode="decimal" step="any" min="0" value="' + p.cost + '"></label>' +
    '<p id="rerr" class="err" hidden></p>' +
    '<button class="btn primary big" type="submit">Add to stock</button>' +
    '</form>';
  $('#back').onclick = () => { ui.pForm = null; render(); };
  $('#rf').onsubmit = e => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const qty = num(fd.get('qty'));
    const cost = num(fd.get('cost'));
    const err = $('#rerr');
    const fail = m => { err.hidden = false; err.textContent = m; };
    if (!(qty > 0)) return fail('Enter how many came in.');
    if (!(cost >= 0)) return fail('Enter the puhunan per unit, 0 or more.');
    const doSave = updateCost => {
      applyRestock(p.id, qty, cost, updateCost);
      saveDb();
      ui.pForm = null;
      toast('Added ' + qtyFmt(qty) + ' to ' + p.name + '.');
      render();
    };
    if (Math.abs(cost - p.cost) > EPS) {
      const s = sheet(
        '<h2>Puhunan changed</h2>' +
        '<p class="muted">This restock cost ' + peso(cost) + ' per ' + esc(p.unit) + '. Saved puhunan is ' + peso(p.cost) + '. Which one for future sales? Past sales do not change.</p>' +
        '<div class="row">' +
        '<button class="btn" id="keepOld" type="button">Keep ' + peso(p.cost) + '</button>' +
        '<button class="btn primary" id="useNew" type="button">Use ' + peso(cost) + '</button>' +
        '</div>'
      );
      s.querySelector('#keepOld').onclick = () => { closeSheet(); doSave(false); };
      s.querySelector('#useNew').onclick = () => { closeSheet(); doSave(true); };
    } else doSave(false);
  };
}

/* ============ Utang ============ */
function renderUtang(scr) {
  if (ui.customer) return renderCustomer(scr);
  if (ui.cForm) return renderCustomerForm(scr);
  const rows = utangCustomers();
  scr.innerHTML =
    '<div class="hero"><span class="muted">Total utang</span><b class="huge">' + peso(totalUtang()) + '</b></div>' +
    '<div class="bar"><h2>Customers</h2><button class="btn primary" id="cAdd" type="button">Add customer</button></div>' +
    (rows.length
      ? rows.map(({ c, bal }) => {
          const od = oldestUnpaidDate(c.id);
          return '<button class="crowbig" type="button" data-id="' + c.id + '">' +
            '<span class="cmain"><b>' + esc(c.name) + '</b>' +
            (od ? '<span class="muted small">since ' + fmtDateY(od) + '</span>' : '') +
            '</span><span class="cbal">' + peso(bal) + '</span></button>';
        }).join('')
      : '<div class="empty"><p><b>No utang right now.</b></p>' +
        '<p class="muted">Utang sales from the Tinda screen will show here.</p></div>');
  $('#cAdd').onclick = () => { ui.cForm = true; render(); };
  scr.querySelectorAll('.crowbig').forEach(b => {
    b.onclick = () => { ui.customer = b.dataset.id; render(); };
  });
}
function renderCustomerForm(scr) {
  scr.innerHTML =
    '<div class="bar"><button class="btn ghost" id="back" type="button">\u2039 Back</button><h2>Add customer</h2><span></span></div>' +
    '<form id="cf" class="form" novalidate>' +
    '<label class="fld"><span>Name</span><input name="name" autocomplete="off"></label>' +
    '<label class="fld"><span>Phone (optional)</span><input name="phone" type="tel" inputmode="tel" autocomplete="off"></label>' +
    '<p id="cerr" class="err" hidden></p>' +
    '<button class="btn primary big" type="submit">Save customer</button>' +
    '</form>';
  $('#back').onclick = () => { ui.cForm = false; render(); };
  $('#cf').onsubmit = e => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const name = String(fd.get('name') || '').trim();
    if (!name) {
      const err = $('#cerr');
      err.hidden = false;
      err.textContent = 'Enter a name.';
      return;
    }
    addCustomer(name, String(fd.get('phone') || '').trim());
    saveDb();
    ui.cForm = false;
    toast('Customer saved.');
    render();
  };
}
function renderCustomer(scr) {
  const c = byId(db.customers, ui.customer);
  if (!c) { ui.customer = null; return renderUtang(scr); }
  const bal = customerBalance(c.id);
  const events = [
    ...db.sales.filter(s => !s.paid && s.customerId === c.id).map(s => ({
      t: 'sale', date: s.date, amt: s.total,
      desc: s.items.map(i => qtyFmt(i.qty) + '\u00D7 ' + i.name).join(', ')
    })),
    ...db.payments.filter(p => p.customerId === c.id).map(p => ({ t: 'pay', date: p.date, amt: p.amount }))
  ].sort((a, b) => (a.date < b.date ? 1 : -1));
  scr.innerHTML =
    '<div class="bar"><button class="btn ghost" id="back" type="button">\u2039 Back</button><h2>' + esc(c.name) + '</h2><span></span></div>' +
    '<div class="hero"><span class="muted">Balance</span><b class="huge">' + peso(bal) + '</b>' +
    (c.phone ? '<span class="muted small">' + esc(c.phone) + '</span>' : '') + '</div>' +
    '<form id="payf" class="payrow" novalidate>' +
    '<input name="amt" type="number" inputmode="decimal" step="any" min="0" placeholder="Amount" aria-label="Bayad amount">' +
    '<button class="btn primary" type="submit">Bayad</button>' +
    '</form>' +
    '<div class="hist">' +
    (events.length
      ? events.map(e => e.t === 'sale'
          ? '<div class="ev"><div><b>Utang ' + peso(e.amt) + '</b><span class="muted small">' + esc(e.desc) + '</span></div>' +
            '<span class="muted small">' + fmtDateY(e.date) + '</span></div>'
          : '<div class="ev pay"><div><b>Bayad ' + peso(e.amt) + '</b></div>' +
            '<span class="muted small">' + fmtDateY(e.date) + '</span></div>'
        ).join('')
      : '<p class="muted">No entries yet.</p>') +
    '</div>';
  $('#back').onclick = () => { ui.customer = null; render(); };
  $('#payf').onsubmit = e => {
    e.preventDefault();
    const amt = num(new FormData(e.target).get('amt'));
    if (!(amt > 0)) { toast('Enter the bayad amount first.'); return; }
    const doPay = () => {
      applyPayment(c.id, amt);
      saveDb();
      toast('Bayad ' + peso(amt) + ' saved for ' + c.name + '.');
      render();
    };
    if (amt > bal + EPS) {
      confirmSheet({
        title: 'More than the balance',
        body: c.name + ' owes ' + peso(bal) + '. Save ' + peso(amt) + ' anyway?',
        okLabel: 'Save bayad',
        onOk: doPay
      });
    } else doPay();
  };
}

/* ============ Kita ============ */
function renderKita(scr) {
  const mk = ui.month;
  const cur = nowMonth();
  const st = monthStats(mk);
  const salesBy = new Map();
  for (const s of salesInMonth(mk)) {
    for (const it of s.items) {
      const e = salesBy.get(it.productId) || { name: productName(it.productId) || it.name, amt: 0 };
      e.amt += it.price * it.qty;
      salesBy.set(it.productId, e);
    }
  }
  const top = [...salesBy.values()].sort((a, b) => b.amt - a.amt).slice(0, 5);
  const maxAmt = top.length ? top[0].amt : 1;
  const tos = turnover(mk).sort((a, b) => {
    if (a.rate == null && b.rate == null) return b.sold - a.sold;
    if (a.rate == null) return 1;
    if (b.rate == null) return -1;
    return b.rate - a.rate;
  }).slice(0, 5);
  const inv = activeProducts();
  const invUnits = inv.reduce((s, p) => s + p.stock, 0);
  const invVal = inv.reduce((s, p) => s + p.stock * p.cost, 0);
  const low = inv.filter(p => p.stock <= db.settings.lowStock).sort(byName);
  const denom = st.cashIn + st.utangAdded;
  const cashPct = denom > 0 ? (st.cashIn / denom) * 100 : 0;
  scr.innerHTML =
    '<div class="mnav">' +
    '<button class="btn ghost" id="mPrev" type="button" aria-label="Previous month">\u2039</button>' +
    '<h2>' + monthLabel(mk) + '</h2>' +
    '<button class="btn ghost" id="mNext" type="button" aria-label="Next month"' + (mk >= cur ? ' disabled' : '') + '>\u203A</button>' +
    '</div>' +
    '<div class="hero"><span class="muted">Kita (gross profit)</span>' +
    '<b class="huge' + (st.gross < -EPS ? ' neg' : '') + '">' + peso(st.gross) + '</b>' +
    (st.gross < -EPS ? '<span class="neg small">You lost money this month.</span>' : '') +
    '</div>' +
    '<div class="stats3">' +
    '<div class="stat"><span class="muted small">Sales</span><b>' + peso(st.total) + '</b></div>' +
    '<div class="stat"><span class="muted small">Puhunan</span><b>' + peso(st.cogs) + '</b></div>' +
    '<div class="stat"><span class="muted small">Utang added</span><b>' + peso(st.utangAdded) + '</b></div>' +
    '</div>' +
    '<section class="card"><h3>Cash in vs utang</h3>' +
    '<div class="split"><div class="fillA" style="width:' + cashPct.toFixed(1) + '%"></div></div>' +
    '<div class="legend"><span>Cash in <b>' + peso(st.cashIn) + '</b></span><span>Still utang <b>' + peso(st.utangAdded) + '</b></span></div>' +
    '<p class="muted small">Cash in counts cash sales this month plus bayad received this month, even bayad for old utang.</p>' +
    '</section>' +
    '<section class="card"><h3>Top selling</h3>' +
    (top.length
      ? top.map(t =>
          '<div class="brow"><div class="blabel"><span>' + esc(t.name) + '</span><b>' + peso(t.amt) + '</b></div>' +
          '<div class="btrack"><div class="bfill" style="width:' + Math.max(4, (t.amt / maxAmt) * 100).toFixed(1) + '%"></div></div></div>'
        ).join('')
      : '<p class="muted">No sales this month yet.</p>') +
    '</section>' +
    '<section class="card"><h3>Fastest turnover</h3>' +
    (tos.length
      ? tos.map(t =>
          '<div class="trow"><span>' + esc(t.name) + '</span><b>' +
          (t.rate == null ? 'no stock held' : t.rate.toFixed(1) + '\u00D7') + '</b></div>'
        ).join('')
      : '<p class="muted">No sales this month yet.</p>') +
    '</section>' +
    '<section class="card"><h3>Inventory left</h3>' +
    '<div class="trow"><span>' + qtyFmt(r2(invUnits)) + ' units</span><b>' + peso(invVal) + ' at puhunan</b></div>' +
    '</section>' +
    '<section class="card"><h3>Low stock</h3>' +
    (low.length
      ? low.map(p =>
          '<div class="trow"><span>' + esc(p.name) + '</span><b class="' + (p.stock < 0 ? 'neg' : '') + '">' + qtyFmt(p.stock) + '</b></div>'
        ).join('')
      : '<p class="muted">Nothing low right now.</p>') +
    '</section>';
  const shiftMonth = d => {
    ui.month = monthShift(ui.month, d);
    if (ui.range && !ui.range.custom) ui.range = null; /* keep export default on the selected month */
    render();
  };
  $('#mPrev').onclick = () => shiftMonth(-1);
  const nx = $('#mNext');
  if (!nx.disabled) nx.onclick = () => shiftMonth(1);
}

/* ============ Settings ============ */
function renderSettings(scr) {
  if (!ui.range) {
    const mb = monthBounds(ui.month);
    ui.range = { from: mb.from, to: mb.to, all: false, custom: false };
  }
  const rng = ui.range;
  scr.innerHTML =
    '<h2 class="pagetitle">Settings</h2>' +
    '<section class="card form" style="margin-top:8px">' +
    '<label class="fld"><span>Store name</span><input id="sName" autocomplete="off" placeholder="Shown at the top of downloads" value="' + esc(db.settings.storeName) + '"></label>' +
    '<label class="fld" style="margin-bottom:0"><span>Low stock level</span><input id="sLow" type="number" inputmode="decimal" step="any" min="0" value="' + db.settings.lowStock + '"></label>' +
    '</section>' +
    '<section class="card">' +
    '<h3>Download my entries</h3>' +
    '<div class="rangerow">' +
    '<label class="fld"><span>From</span><input id="dFrom" type="date" value="' + rng.from + '"' + (rng.all ? ' disabled' : '') + '></label>' +
    '<label class="fld"><span>To</span><input id="dTo" type="date" value="' + rng.to + '"' + (rng.all ? ' disabled' : '') + '></label>' +
    '</div>' +
    '<label class="chk"><input id="dAll" type="checkbox"' + (rng.all ? ' checked' : '') + '> All time</label>' +
    '<div class="dl">' +
    '<button class="btn" type="button" data-dl="sales">Sales (CSV)</button>' +
    '<button class="btn" type="button" data-dl="restocks">Restocks (CSV)</button>' +
    '<button class="btn" type="button" data-dl="utang">Utang (CSV)</button>' +
    '<button class="btn" type="button" data-dl="products">Products (CSV)</button>' +
    '<button class="btn" type="button" data-dl="monthly">Monthly summary (CSV)</button>' +
    '<button class="btn" type="button" data-dl="backup">Everything (JSON)</button>' +
    '</div>' +
    '<p class="muted small">Files save straight to this phone. Open them in Excel or Google Sheets.</p>' +
    '</section>' +
    '<section class="card">' +
    '<h3>Backup and restore</h3>' +
    '<p class="muted small">Everything (JSON) above is the full backup. Download one regularly. Entries live only on this phone: if it is lost or its browser storage is cleared, they are gone.</p>' +
    '<label class="btn big filebtn">Restore from backup<input id="restoreFile" type="file" accept=".json,application/json" hidden></label>' +
    '</section>' +
    '<section class="card">' +
    '<h3>Start over</h3>' +
    '<button class="btn big danger-ghost" id="wipe" type="button">Clear all data</button>' +
    '</section>' +
    '<p class="muted small center" style="margin-top:16px">Listahan \u00B7 data stays on this phone</p>';
  $('#sName').onchange = e => { db.settings.storeName = e.target.value.trim(); saveDb(); $('#storeTitle').textContent = db.settings.storeName || 'Listahan'; };
  $('#sLow').onchange = e => {
    const v = num(e.target.value);
    if (v >= 0) { db.settings.lowStock = v; saveDb(); }
    else { e.target.value = db.settings.lowStock; toast('Low stock level must be 0 or more.'); }
  };
  $('#dAll').onchange = e => { rng.all = e.target.checked; rng.custom = true; render(); };
  $('#dFrom').onchange = e => { if (e.target.value) { rng.from = e.target.value; rng.custom = true; } };
  $('#dTo').onchange = e => { if (e.target.value) { rng.to = e.target.value; rng.custom = true; } };
  scr.querySelectorAll('[data-dl]').forEach(b => { b.onclick = () => doDownload(b.dataset.dl); });
  $('#restoreFile').onchange = e => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    f.text().then(t => {
      let d = null;
      try { d = JSON.parse(t); } catch (err) {}
      const nd = d && normalizeDb(d);
      if (!nd) {
        toast('That file is not a Listahan backup, or it is a different version. Pick the Everything (JSON) file you downloaded.');
        return;
      }
      confirmSheet({
        title: 'Restore this backup?',
        body: 'It replaces everything on this phone with what is in the file.',
        okLabel: 'Restore',
        onOk: () => {
          db = nd;
          saveDb();
          ui.cart.clear();
          ui.customer = null; ui.pForm = null; ui.cForm = false; ui.range = null;
          render();
          toast('Backup restored.');
        }
      });
    }).catch(() => toast('Could not read that file. Try picking it again.'));
  };
  $('#wipe').onclick = () => confirmSheet({
    title: 'Clear all data?',
    body: 'This deletes every product, sale, utang, and payment on this phone. Download a backup first.',
    okLabel: 'Delete everything',
    danger: true,
    requireText: 'DELETE',
    onOk: () => {
      try { localStorage.removeItem(KEY); } catch (e) {}
      db = blankDb();
      ui.cart.clear();
      ui.customer = null; ui.pForm = null; ui.cForm = false; ui.range = null;
      render();
      toast('All data cleared.');
    }
  });
}
function currentRange() {
  const rng = ui.range;
  if (!rng || rng.all) return null;
  if (rng.from > rng.to) { toast('The From date is after the To date. Fix the dates first.'); return undefined; }
  return { from: rng.from, to: rng.to };
}
function doDownload(kind) {
  const rng = currentRange();
  if (rng === undefined) return;
  const tag = rangeTag(rng);
  if (kind === 'sales') downloadFile('listahan-tinda-' + tag + '.csv', toCsv(salesCsv(rng)), 'text/csv;charset=utf-8');
  else if (kind === 'restocks') downloadFile('listahan-restocks-' + tag + '.csv', toCsv(restocksCsv(rng)), 'text/csv;charset=utf-8');
  else if (kind === 'utang') downloadFile('listahan-utang-' + localYMD(nowIso()) + '.csv', toCsv(utangCsv()), 'text/csv;charset=utf-8');
  else if (kind === 'products') downloadFile('listahan-paninda-' + localYMD(nowIso()) + '.csv', toCsv(productsCsv()), 'text/csv;charset=utf-8');
  else if (kind === 'monthly') downloadFile('listahan-monthly-' + tag + '.csv', toCsv(monthlyCsv(rng)), 'text/csv;charset=utf-8');
  else if (kind === 'backup') downloadFile('listahan-backup-' + localYMD(nowIso()) + '.json', JSON.stringify(db, null, 2), 'application/json');
  toast('Saved to your Downloads.');
}

/* ============ boot ============ */
function boot() {
  const loaded = loadDb();
  db = loaded.db;
  ui = {
    tab: 'tinda', search: '', cart: new Map(), month: nowMonth(),
    customer: null, pForm: null, cForm: false, undo: null, range: null
  };
  const tabs = $('#tabs');
  tabs.innerHTML = TABS.map(([k, l]) => '<button type="button" data-tab="' + k + '">' + l + '</button>').join('');
  tabs.querySelectorAll('button').forEach(b => {
    b.onclick = () => { ui.customer = null; ui.pForm = null; ui.cForm = false; go(b.dataset.tab); };
  });
  render();
  if (loaded.corrupt) {
    toast('Saved entries could not be read, so the app started empty. A copy of the old data was kept in browser storage.');
  }
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }
}

if (typeof document !== 'undefined') {
  boot();
} else if (typeof module !== 'undefined') {
  /* Test surface: lets the self-check in step 2 run the math outside a browser. */
  module.exports = {
    blankDb, normalizeDb, uid, esc, num, r2, m2, peso, qtyFmt,
    localYMD, monthKey, monthShift, monthBounds,
    addProduct, updateProduct, applySale, undoSaleById, applyRestock, addCustomer, applyPayment,
    customerBalance, oldestUnpaidDate, totalUtang, utangCustomers,
    monthStats, unitsSoldIn, stockAtMonthStart, stockAtMonthEnd, turnover,
    csvCell, toCsv, salesCsv, restocksCsv, utangCsv, productsCsv, monthlyCsv, inRange, rangeTag,
    _setDb(o) { db = normalizeDb(o) || blankDb(); },
    _db() { return db; }
  };
}
