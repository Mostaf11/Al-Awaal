// ===== إعدادات =====
const API_URL = "https://tqxjpkeuajiywzjvouhn.supabase.co/functions/v1/api";

const state = {
  token: "",
  user: null,            // { id, fullName, role }
  products: [],
  parties: [],
  purchaseLines: [],
  editingId: null,
};

// ===== أدوات مساعدة =====
const $ = (id) => document.getElementById(id);

const esc = (v) =>
  String(v ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));

const money = (n) =>
  Number(n || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const isAdmin = () => state.user?.role === "Admin";

/** تاريخ بصيغة YYYY-MM-DD بتوقيت المتصفح (مصر) */
const fmt = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

// ===== الاتصال بالسيرفر =====
async function api(action, payload = {}) {
  const headers = { "Content-Type": "application/json" };
  if (state.token) headers.Authorization = `Bearer ${state.token}`;

  let res;
  try {
    res = await fetch(API_URL, {
      method: "POST",
      headers,
      body: JSON.stringify({ action, ...payload }),
    });
  } catch {
    throw new Error("مفيش اتصال بالسيرفر، اتأكد من الإنترنت");
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401) logout("انتهت الجلسة، سجّل دخول تاني");
    throw new Error(data.error || "حصل خطأ");
  }
  return data;
}

// ===== الجلسة =====
function saveSession() {
  sessionStorage.setItem("session", JSON.stringify({ token: state.token, user: state.user }));
}

function logout(message = "") {
  state.token = "";
  state.user = null;
  state.purchaseLines = [];
  sessionStorage.removeItem("session");
  $("appView").hidden = true;
  $("loginView").hidden = false;
  $("loginError").textContent = message;
}

async function enterApp() {
  $("loginView").hidden = true;
  $("appView").hidden = false;
  $("userName").textContent =
    `${state.user.fullName} (${isAdmin() ? "مدير" : "كاشير"})`;

  document.querySelectorAll(".admin-only").forEach((el) => (el.hidden = !isAdmin()));

  await loadMasterData();
  showView("reports");
}

async function loadMasterData() {
  const snap = await api("snapshot");
  state.products = snap.products || [];
  state.parties = snap.parties || [];
  renderProductsTable();
  fillPurchaseSelects();
}

// ===== التنقل =====
function showView(name) {
  document.querySelectorAll(".view").forEach((v) => (v.hidden = v.id !== `${name}View`));
  document.querySelectorAll(".nav-btn").forEach((b) =>
    b.classList.toggle("active", b.dataset.view === name));

  if (name === "reports") applyPeriod("day");
  if (name === "products") resetProductForm();
}

// ===== التقارير =====
const SUMMARY_LABELS = [
  ["invoices", "عدد الفواتير", false],
  ["sales", "إجمالي المبيعات", true],
  ["discounts", "الخصومات", true],
  ["returns", "المرتجعات", true],
  ["netSales", "صافي المبيعات", true],
  ["cogs", "تكلفة البضاعة", true],
  ["grossProfit", "مجمل الربح", true],
  ["expenses", "المصروفات", true],
  ["netProfit", "صافي الربح", true],
  ["purchases", "المشتريات", true],
];

function periodRange(period) {
  const today = new Date();
  if (period === "week") {
    const from = new Date(today);
    from.setDate(today.getDate() - 6);
    return { from: fmt(from), to: fmt(today) };
  }
  if (period === "month") {
    return { from: fmt(new Date(today.getFullYear(), today.getMonth(), 1)), to: fmt(today) };
  }
  return { from: fmt(today), to: fmt(today) };
}

async function applyPeriod(period) {
  const r = periodRange(period);
  $("fromDate").value = r.from;
  $("toDate").value = r.to;
  document.querySelectorAll(".period").forEach((b) =>
    b.classList.toggle("active", b.dataset.period === period));
  await loadReport(r.from, r.to);
}

async function loadReport(from, to) {
  $("reportMsg").textContent = "";
  if (!from || !to) {
    $("reportMsg").textContent = "اختار التاريخين";
    return;
  }
  try {
    const data = await api("report", { from, to });
    renderSummary(data.summary);
    renderDays(data.byDay);
    renderTop(data.topProducts);
    if (typeof loadInvoices === "function") loadInvoices(from, to);
  } catch (err) {
    $("reportMsg").textContent = err.message;
  }
}

function renderSummary(s) {
  $("summary").innerHTML = SUMMARY_LABELS
    .filter(([key]) => key in s)
    .map(([key, label, isMoney]) => {
      const value = isMoney ? `${money(s[key])} ج.م` : s[key];
      const tone = key === "netProfit" ? (s[key] >= 0 ? "good" : "bad") : "";
      return `<div class="stat ${tone}"><span>${label}</span><strong>${value}</strong></div>`;
    })
    .join("");
}

function renderDays(rows) {
  const body = rows.length
    ? rows.map((r) => `
        <tr>
          <td>${esc(r.day)}</td>
          <td>${r.invoices}</td>
          <td>${money(r.sales)}</td>
          <td>${money(r.returns)}</td>
          <td>${money(r.sales - r.returns)}</td>
        </tr>`).join("")
    : `<tr><td colspan="5">لا توجد بيانات في الفترة دي</td></tr>`;

  $("daysTable").innerHTML = `
    <thead><tr><th>اليوم</th><th>الفواتير</th><th>المبيعات</th><th>المرتجعات</th><th>الصافي</th></tr></thead>
    <tbody>${body}</tbody>`;
}

function renderTop(rows) {
  const body = rows.length
    ? rows.map((r) => `
        <tr>
          <td>${esc(r.name)}</td>
          <td>${r.qty}</td>
          <td>${money(r.revenue)}</td>
        </tr>`).join("")
    : `<tr><td colspan="3">لا توجد مبيعات في الفترة دي</td></tr>`;

  $("topTable").innerHTML = `
    <thead><tr><th>الصنف</th><th>الكمية</th><th>الإيراد</th></tr></thead>
    <tbody>${body}</tbody>`;
}

// ===== المنتجات (المدير) =====
function renderProductsTable() {
  const q = $("productSearch").value.trim().toLowerCase();
  const rows = state.products.filter((p) =>
    !q || `${p.name} ${p.barcode}`.toLowerCase().includes(q));

  const body = rows.map((p) => `
    <tr class="clickable" data-id="${p.id}">
      <td>${esc(p.barcode)}</td>
      <td>${esc(p.name)}</td>
      <td>${esc(p.category)}</td>
      <td>${money(p.sale_price)}</td>
      <td>${money(p.cost_price)}</td>
      <td>${p.quantity}</td>
    </tr>`).join("");

  $("productsTable").innerHTML = `
    <thead><tr><th>الباركود</th><th>الاسم</th><th>التصنيف</th><th>سعر البيع</th><th>التكلفة</th><th>الكمية</th></tr></thead>
    <tbody>${body}</tbody>`;
}

function suggestBarcode() {
  const nums = state.products
    .map((p) => p.barcode)
    .filter((b) => /^\d{1,9}$/.test(b))
    .map(Number);
  return String(Math.max(100000, ...nums) + 1);
}

function fillProductForm(id) {
  const p = state.products.find((x) => x.id === id);
  if (!p) return;

  state.editingId = id;
  $("productFormTitle").textContent = `تعديل: ${p.name}`;
  $("productId").value = id;
  $("pBarcode").value = p.barcode;
  $("pBarcode").disabled = true;
  $("pName").value = p.name;
  $("pCategory").value = p.category ?? "";
  $("pCost").value = p.cost_price;
  $("pSale").value = p.sale_price;
  $("pQty").value = p.quantity;
  $("pQty").disabled = true;
  $("pMin").value = p.min_quantity;
  $("productMsg").textContent = "";
}

function resetProductForm() {
  state.editingId = null;
  $("productForm").reset();
  $("productFormTitle").textContent = "إضافة منتج";
  $("pBarcode").disabled = false;
  $("pQty").disabled = false;
  $("pBarcode").value = suggestBarcode();
  $("productMsg").textContent = "";
}

// ===== المشتريات (المدير) =====
function fillPurchaseSelects() {
  $("purSupplier").innerHTML =
    `<option value="">مورد غير محدد</option>` +
    state.parties
      .filter((p) => p.type === "Supplier")
      .map((p) => `<option value="${p.id}">${esc(p.name)}</option>`)
      .join("");

  $("purProduct").innerHTML = state.products
    .map((p) => `<option value="${p.id}" data-cost="${p.cost_price}">${esc(p.name)}</option>`)
    .join("");

  syncPurchaseCost();
}

function syncPurchaseCost() {
  const opt = $("purProduct").selectedOptions[0];
  $("purCost").value = opt?.dataset.cost ?? "";
}

function renderPurchaseLines() {
  const body = state.purchaseLines.map((l, i) => `
    <tr>
      <td>${esc(l.name)}</td>
      <td>${l.quantity}</td>
      <td>${money(l.unit_cost)}</td>
      <td>${money(l.quantity * l.unit_cost)}</td>
      <td><button class="link" data-remove="${i}">حذف</button></td>
    </tr>`).join("");

  $("purLines").innerHTML = `
    <thead><tr><th>الصنف</th><th>الكمية</th><th>سعر الشراء</th><th>الإجمالي</th><th></th></tr></thead>
    <tbody>${body || `<tr><td colspan="5">لم تُضف أصناف بعد</td></tr>`}</tbody>`;

  const total = state.purchaseLines.reduce((s, l) => s + l.quantity * l.unit_cost, 0);
  $("purTotal").textContent = money(total);
}

// ===== الأحداث =====
$("loginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  $("loginError").textContent = "";
  try {
    const data = await api("login", {
      username: $("username").value.trim(),
      password: $("password").value,
    });
    state.token = data.token;
    state.user = data.user;
    saveSession();
    $("password").value = "";
    await enterApp();
  } catch (err) {
    $("loginError").textContent = err.message;
  }
});

$("logoutBtn").addEventListener("click", () => logout());

document.querySelectorAll(".nav-btn").forEach((b) =>
  b.addEventListener("click", () => showView(b.dataset.view)));

document.querySelectorAll(".period").forEach((b) =>
  b.addEventListener("click", () => applyPeriod(b.dataset.period)));

$("customBtn").addEventListener("click", () => loadReport($("fromDate").value, $("toDate").value));

$("productSearch").addEventListener("input", renderProductsTable);

$("productsTable").addEventListener("click", (e) => {
  const tr = e.target.closest("tr[data-id]");
  if (tr) fillProductForm(Number(tr.dataset.id));
});

$("productReset").addEventListener("click", resetProductForm);

$("productForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const name = $("pName").value.trim();
  if (!name) {
    $("productMsg").textContent = "الاسم مطلوب";
    return;
  }

  const product = {
    name,
    category: $("pCategory").value.trim(),
    cost_price: Number($("pCost").value || 0),
    sale_price: Number($("pSale").value || 0),
    min_quantity: Number($("pMin").value || 0),
  };

  try {
    if (state.editingId) {
      await api("update_product", { product: { ...product, id: state.editingId } });
      $("productMsg").textContent = "تم حفظ التعديل";
    } else {
      await api("add_product", {
        product: {
          ...product,
          barcode: $("pBarcode").value.trim(),
          quantity: Number($("pQty").value || 0),
        },
      });
      $("productMsg").textContent = "تم إضافة المنتج";
    }
    await loadMasterData();
    resetProductForm();
    $("productMsg").textContent = $("productMsg").textContent || "تم";
  } catch (err) {
    $("productMsg").textContent = err.message;
  }
});

$("purProduct").addEventListener("change", syncPurchaseCost);

$("addLineBtn").addEventListener("click", () => {
  const productId = Number($("purProduct").value);
  const qty = Number($("purQty").value);
  const cost = Number($("purCost").value);

  if (!productId || !(qty > 0) || !(cost > 0)) {
    $("purMsg").textContent = "أدخل كمية وسعر شراء صحيحين";
    return;
  }

  const product = state.products.find((p) => p.id === productId);
  state.purchaseLines.push({
    product_id: productId,
    name: product?.name ?? "",
    quantity: qty,
    unit_cost: cost,
  });

  $("purQty").value = 1;
  $("purMsg").textContent = "";
  renderPurchaseLines();
});

$("purLines").addEventListener("click", (e) => {
  const idx = e.target.dataset.remove;
  if (idx === undefined) return;
  state.purchaseLines.splice(Number(idx), 1);
  renderPurchaseLines();
});

$("savePurchase").addEventListener("click", async () => {
  if (state.purchaseLines.length === 0) {
    $("purMsg").textContent = "أضف أصنافاً للفاتورة أولاً";
    return;
  }

  const total = state.purchaseLines.reduce((s, l) => s + l.quantity * l.unit_cost, 0);
  const paid = Number($("purPaid").value || 0);
  const partyId = $("purSupplier").value ? Number($("purSupplier").value) : null;

  if (paid > total) {
    $("purMsg").textContent = "المدفوع أكبر من إجمالي الفاتورة";
    return;
  }
  if (paid < total && !partyId) {
    $("purMsg").textContent = "اختار المورد للفواتير غير المدفوعة بالكامل";
    return;
  }

  try {
    await api("add_purchase", {
      party_id: partyId,
      paid,
      items: state.purchaseLines.map(({ product_id, quantity, unit_cost }) => ({
        product_id, quantity, unit_cost,
      })),
    });
    state.purchaseLines = [];
    $("purPaid").value = 0;
    renderPurchaseLines();
    $("purMsg").textContent = "تم حفظ الفاتورة وتحديث المخزون";
    await loadMasterData();
  } catch (err) {
    $("purMsg").textContent = err.message;
  }
});

// ===== البداية =====
async function boot() {
  const saved = JSON.parse(sessionStorage.getItem("session") || "null");
  if (saved?.token) {
    state.token = saved.token;
    state.user = saved.user;
    try {
      await enterApp();
      return;
    } catch {
      logout("انتهت الجلسة، سجّل دخول تاني");
      return;
    }
  }
  $("loginView").hidden = false;
}

boot();
