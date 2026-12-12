
// ==========================================
// مكتبة الأوائل - ERP_AlAwaal
// Supabase API Integration
// ==========================================

const API_URL =
  "https://duqzvctllbnnpxltlhqe.supabase.co/functions/v1/api";

const state = {
  token: "",
  user: null,
  products: [],
  parties: [],
  purchaseLines: [],
  editingId: null,
};

const $ = (id) => document.getElementById(id);

const esc = (v) =>
  String(v ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[c]));

const money = n =>
  Number(n || 0).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

const isAdmin = () => state.user?.role === "Admin";
const isManager = () =>
  ["Admin", "Manager"].includes(state.user?.role);

const fmt = d =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

// ==========================================
// API
// ==========================================

async function api(action, payload = {}) {
  const headers = { "Content-Type": "application/json" };

  if (state.token)
    headers.Authorization = `Bearer ${state.token}`;

  let response;

  try {
    response = await fetch(API_URL, {
      method: "POST",
      headers,
      body: JSON.stringify({ action, ...payload }),
    });
  } catch {
    throw new Error("تعذر الاتصال بالسيرفر. تحقق من الإنترنت.");
  }

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    if (response.status === 401 && action !== "login") {
      logout("انتهت الجلسة، سجل الدخول مرة أخرى");
    }

    throw new Error(data.error || "حدث خطأ في الاتصال");
  }

  return data;
}

// ==========================================
// Session
// ==========================================

function saveSession() {
  sessionStorage.setItem(
    "session",
    JSON.stringify({
      token: state.token,
      user: state.user,
    })
  );
}

function logout(message = "") {
  state.token = "";
  state.user = null;
  state.products = [];
  state.parties = [];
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
    `${state.user.fullName} (${
      state.user.role === "Admin" ? "مدير" :
      state.user.role === "Manager" ? "مشرف" : "كاشير"
    })`;

  document.querySelectorAll(".admin-only").forEach(el => {
    el.hidden = !isManager();
  });

  await loadMasterData();
  showView("reports");
}

// ==========================================
// Load database data
// ==========================================

async function loadMasterData() {
  const [products, parties] = await Promise.all([
    api("list", { table: "products" }),
    api("list", { table: "parties" }),
  ]);

  state.products = products.rows || [];
  state.parties = parties.rows || [];

  renderProductsTable();
  fillPurchaseSelects();
}

// ==========================================
// Navigation
// ==========================================

function showView(name) {
  document.querySelectorAll(".view").forEach(v => {
    v.hidden = v.id !== `${name}View`;
  });

  document.querySelectorAll(".nav-btn").forEach(b => {
    b.classList.toggle("active", b.dataset.view === name);
  });

  if (name === "reports") applyPeriod("day");
  if (name === "products") resetProductForm();
}

// ==========================================
// Reports
// ==========================================

function periodRange(period) {
  const today = new Date();

  if (period === "week") {
    const from = new Date(today);
    from.setDate(today.getDate() - 6);
    return { from: fmt(from), to: fmt(today) };
  }

  if (period === "month") {
    return {
      from: fmt(new Date(today.getFullYear(), today.getMonth(), 1)),
      to: fmt(today),
    };
  }

  return { from: fmt(today), to: fmt(today) };
}

async function applyPeriod(period) {
  const range = periodRange(period);

  $("fromDate").value = range.from;
  $("toDate").value = range.to;

  document.querySelectorAll(".period").forEach(b => {
    b.classList.toggle("active", b.dataset.period === period);
  });

  await loadReport(range.from, range.to);
}

function findProfitValue(rows, label) {
  const row = (rows || []).find(x => x["البند"] === label);
  return Number(row?.["المبلغ"] || 0);
}

async function loadReport(from, to) {
  $("reportMsg").textContent = "";

  if (!from || !to || from > to) {
    $("reportMsg").textContent = "اختار فترة زمنية صحيحة";
    return;
  }

  try {
    // الكاشير لا يملك صلاحية التقارير المالية
    if (!isManager()) {
      $("summary").innerHTML = "";
      $("daysTable").innerHTML = "";
      $("topTable").innerHTML = "";

      await loadInvoices(from, to);
      $("reportMsg").textContent =
        "يمكنك الاطلاع على فواتيرك، أما التقارير المالية فللمدير والمشرف.";
      return;
    }

    const [dashboard, profit, top, invoices, purchases] =
      await Promise.all([
        api("dashboard"),
        api("report", { name: "profit", from, to }),
        api("report", { name: "top_products", from, to }),
        api("invoices", { from, to }),
        api("report", { name: "purchases", from, to }),
      ]);

    renderSummary(
      dashboard,
      profit.rows || [],
      purchases.rows || []
    );

    renderDays(invoices.invoices || []);
    renderTop(top.rows || []);
    renderInvoicesTable(invoices.invoices || []);

  } catch (err) {
    $("reportMsg").textContent = err.message;
  }
}

function renderSummary(dashboard, profitRows, purchaseRows) {
  const values = [
    ["مبيعات اليوم", money(dashboard.sales_today) + " ج.م"],
    ["فواتير اليوم", dashboard.invoices_today || 0],
    ["المبيعات", money(findProfitValue(profitRows, "إجمالي المبيعات قبل المرتجعات")) + " ج.م"],
    ["المرتجعات", money(findProfitValue(profitRows, "المرتجعات")) + " ج.م"],
    ["صافي المبيعات", money(findProfitValue(profitRows, "صافي المبيعات")) + " ج.م"],
    ["تكلفة البضاعة", money(findProfitValue(profitRows, "تكلفة البضاعة المباعة (صافية)")) + " ج.م"],
    ["مجمل الربح", money(findProfitValue(profitRows, "مجمل الربح")) + " ج.م"],
    ["المصروفات", money(findProfitValue(profitRows, "المصروفات")) + " ج.م"],
    ["صافي الربح", money(findProfitValue(profitRows, "صافي الربح")) + " ج.م"],
    ["المشتريات", money(purchaseRows.reduce((s, r) => s + Number(r["الإجمالي"] || 0), 0)) + " ج.م"],
    ["المخزون المنخفض", dashboard.low_stock || 0],
    ["مستحقات العملاء", money(dashboard.receivables) + " ج.م"],
    ["مستحقات الموردين", money(dashboard.payables) + " ج.م"],
  ];

  $("summary").innerHTML = values.map(([label, value]) => `
    <div class="stat">
      <span>${esc(label)}</span>
      <strong>${esc(value)}</strong>
    </div>
  `).join("");
}

function renderDays(invoices) {
  const groups = {};

  invoices.forEach(inv => {
    const day = fmt(new Date(inv.date));
    if (!groups[day]) {
      groups[day] = { count: 0, total: 0 };
    }

    groups[day].count++;
    groups[day].total += Number(inv.total || 0);
  });

  const rows = Object.entries(groups).sort((a, b) =>
    b[0].localeCompare(a[0])
  );

  const body = rows.length
    ? rows.map(([day, data]) => `
        <tr>
          <td>${esc(day)}</td>
          <td>${data.count}</td>
          <td>${money(data.total)}</td>
        </tr>
      `).join("")
    : `<tr><td colspan="3">لا توجد بيانات في الفترة دي</td></tr>`;

  $("daysTable").innerHTML = `
    <thead>
      <tr>
        <th>اليوم</th>
        <th>عدد الفواتير</th>
        <th>المبيعات</th>
      </tr>
    </thead>
    <tbody>${body}</tbody>
  `;
}

function renderTop(rows) {
  const body = rows.length
    ? rows.map(r => `
        <tr>
          <td>${esc(r["الصنف"])}</td>
          <td>${r["الكمية المباعة"]}</td>
          <td>${money(r["الإيراد"])}</td>
        </tr>
      `).join("")
    : `<tr><td colspan="3">لا توجد مبيعات</td></tr>`;

  $("topTable").innerHTML = `
    <thead>
      <tr><th>الصنف</th><th>الكمية</th><th>الإيراد</th></tr>
    </thead>
    <tbody>${body}</tbody>
  `;
}

function renderInvoicesTable(rows) {
  const adminCol = isManager() ? "<th>الكاشير</th>" : "";

  const body = rows.length
    ? rows.map(r => `
        <tr class="clickable" data-invoice="${r.id}">
          <td>${esc(formatDate(r.date))}</td>
          <td>${esc(r.no)}</td>
          <td>${esc(r.customer)}</td>
          <td>${r.paymentType === "Credit" ? "آجل" : "نقدي"}</td>
          <td>${money(r.total)}</td>
          ${isManager() ? `<td>${esc(r.cashier)}</td>` : ""}
        </tr>
      `).join("")
    : `<tr><td colspan="${isManager() ? 6 : 5}">لا توجد فواتير</td></tr>`;

  $("invoicesTable").innerHTML = `
    <thead>
      <tr>
        <th>التاريخ</th>
        <th>رقم الفاتورة</th>
        <th>العميل</th>
        <th>الدفع</th>
        <th>الإجمالي</th>
        ${adminCol}
      </tr>
    </thead>
    <tbody>${body}</tbody>
  `;
}

async function loadInvoices(from, to) {
  const data = await api("invoices", { from, to });
  renderInvoicesTable(data.invoices || []);
}

// ==========================================
// Products
// ==========================================

function renderProductsTable() {
  const q = $("productSearch").value.trim().toLowerCase();

  const rows = state.products.filter(p =>
    !q || `${p.name} ${p.barcode}`.toLowerCase().includes(q)
  );

  const body = rows.map(p => `
    <tr class="clickable" data-id="${p.id}">
      <td>${esc(p.barcode)}</td>
      <td>${esc(p.name)}</td>
      <td>${esc(p.category)}</td>
      <td>${money(p.sale_price)}</td>
      ${isManager() ? `<td>${money(p.cost_price)}</td>` : ""}
      <td>${p.quantity}</td>
    </tr>
  `).join("");

  $("productsTable").innerHTML = `
    <thead>
      <tr>
        <th>الباركود</th>
        <th>الاسم</th>
        <th>التصنيف</th>
        <th>سعر البيع</th>
        ${isManager() ? "<th>التكلفة</th>" : ""}
        <th>الكمية</th>
      </tr>
    </thead>
    <tbody>${body || "<tr><td colspan='6'>لا توجد منتجات</td></tr>"}</tbody>
  `;
}

async function suggestBarcode() {
  const data = await api("next_barcode");
  return data.barcode;
}

async function resetProductForm() {
  state.editingId = null;
  $("productForm").reset();
  $("productFormTitle").textContent = "إضافة منتج";
  $("pBarcode").disabled = false;
  $("pQty").disabled = false;
  $("productMsg").textContent = "";

  try {
    $("pBarcode").value = await suggestBarcode();
  } catch (err) {
    $("productMsg").textContent = err.message;
  }
}

function fillProductForm(id) {
  const p = state.products.find(x => x.id === id);
  if (!p) return;

  state.editingId = id;

  $("productFormTitle").textContent = `تعديل: ${p.name}`;
  $("productId").value = id;
  $("pBarcode").value = p.barcode;
  $("pBarcode").disabled = true;
  $("pName").value = p.name;
  $("pCategory").value = p.category ?? "";
  $("pCost").value = p.cost_price ?? 0;
  $("pSale").value = p.sale_price;
  $("pQty").value = p.quantity;
  $("pQty").disabled = true;
  $("pMin").value = p.min_quantity ?? 0;
  $("productMsg").textContent = "";
}

async function saveProduct(e) {
  e.preventDefault();

  const name = $("pName").value.trim();
  const sale = Number($("pSale").value);
  const cost = Number($("pCost").value || 0);
  const min = Number($("pMin").value || 0);

  if (!name || sale < 0 || cost < 0 || min < 0) {
    $("productMsg").textContent = "راجع بيانات المنتج";
    return;
  }

  const data = {
    name,
    category: $("pCategory").value.trim(),
    cost_price: cost,
    sale_price: sale,
    min_quantity: min,
  };

  try {
    if (state.editingId) {
      await api("save", {
        table: "products",
        id: state.editingId,
        data,
      });
    } else {
      data.barcode = $("pBarcode").value.trim();
      data.quantity = Number($("pQty").value || 0);

      await api("save", {
        table: "products",
        data,
      });
    }

    $("productMsg").textContent = "تم حفظ المنتج بنجاح";
    await loadMasterData();
    await resetProductForm();

  } catch (err) {
    $("productMsg").textContent = err.message;
  }
}

// ==========================================
// Purchases
// ==========================================

function fillPurchaseSelects() {
  $("purSupplier").innerHTML =
    `<option value="">مورد غير محدد</option>` +
    state.parties
      .filter(p => p.type === "Supplier")
      .map(p => `<option value="${p.id}">${esc(p.name)}</option>`)
      .join("");

  $("purProduct").innerHTML = state.products
    .map(p => `
      <option value="${p.id}" data-cost="${p.cost_price}">
        ${esc(p.name)}
      </option>
    `).join("");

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
    </tr>
  `).join("");

  $("purLines").innerHTML = `
    <thead>
      <tr><th>الصنف</th><th>الكمية</th><th>السعر</th><th>الإجمالي</th><th></th></tr>
    </thead>
    <tbody>${body || "<tr><td colspan='5'>لم تضف أصنافاً</td></tr>"}</tbody>
  `;

  const total = state.purchaseLines.reduce(
    (s, l) => s + l.quantity * l.unit_cost, 0
  );

  $("purTotal").textContent = money(total);
}

async function savePurchase() {
  if (!state.purchaseLines.length) {
    $("purMsg").textContent = "أضف أصنافاً للفاتورة أولاً";
    return;
  }

  const total = state.purchaseLines.reduce(
    (s, l) => s + l.quantity * l.unit_cost, 0
  );

  const paid = Number($("purPaid").value || 0);
  const partyId = $("purSupplier").value
    ? Number($("purSupplier").value)
    : null;

  if (paid < 0 || paid > total) {
    $("purMsg").textContent = "راجع قيمة المدفوع";
    return;
  }

  if (paid < total && !partyId) {
    $("purMsg").textContent = "اختار المورد للفواتير غير المدفوعة بالكامل";
    return;
  }

  try {
    await api("purchase", {
      purchase: {
        client_ref: crypto.randomUUID(),
        party_id: partyId,
        paid_amount: paid,
        items: state.purchaseLines.map(l => ({
          product_id: l.product_id,
          quantity: l.quantity,
          unit_cost: l.unit_cost,
        })),
      },
    });

    state.purchaseLines = [];
    $("purPaid").value = 0;
    $("purMsg").textContent = "تم حفظ فاتورة الشراء وتحديث المخزون";

    renderPurchaseLines();
    await loadMasterData();

  } catch (err) {
    $("purMsg").textContent = err.message;
  }
}

// ==========================================
// Events
// ==========================================

$("loginForm").addEventListener("submit", async e => {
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

document.querySelectorAll(".nav-btn").forEach(b =>
  b.addEventListener("click", () => showView(b.dataset.view))
);

document.querySelectorAll(".period").forEach(b =>
  b.addEventListener("click", () => applyPeriod(b.dataset.period))
);

$("customBtn").addEventListener("click", () =>
  loadReport($("fromDate").value, $("toDate").value)
);

$("productSearch").addEventListener("input", renderProductsTable);

$("productsTable").addEventListener("click", e => {
  const tr = e.target.closest("tr[data-id]");
  if (tr) fillProductForm(Number(tr.dataset.id));
});

$("productReset").addEventListener("click", resetProductForm);
$("productForm").addEventListener("submit", saveProduct);

$("purProduct").addEventListener("change", syncPurchaseCost);

$("addLineBtn").addEventListener("click", () => {
  const productId = Number($("purProduct").value);
  const qty = Number($("purQty").value);
  const cost = Number($("purCost").value);

  if (!productId || qty <= 0 || cost <= 0) {
    $("purMsg").textContent = "أدخل كمية وسعر شراء صحيحين";
    return;
  }

  const p = state.products.find(x => x.id === productId);

  state.purchaseLines.push({
    product_id: productId,
    name: p?.name ?? "",
    quantity: qty,
    unit_cost: cost,
  });

  $("purQty").value = 1;
  $("purMsg").textContent = "";
  renderPurchaseLines();
});

$("purLines").addEventListener("click", e => {
  const idx = e.target.dataset.remove;
  if (idx === undefined) return;

  state.purchaseLines.splice(Number(idx), 1);
  renderPurchaseLines();
});

$("savePurchase").addEventListener("click", savePurchase);

// ==========================================
// Boot
// ==========================================

async function boot() {
  const saved = JSON.parse(
    sessionStorage.getItem("session") || "null"
  );

  if (saved?.token && saved?.user) {
    state.token = saved.token;
    state.user = saved.user;

    try {
      await enterApp();
      return;
    } catch (err) {
      logout("تعذر استعادة الجلسة: " + err.message);
      return;
    }
  }

  $("loginView").hidden = false;
}

boot();
