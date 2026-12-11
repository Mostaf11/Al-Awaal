// ===== قايمة الفواتير وتفاصيلها =====
// بيعتمد على الدوال والمتغيرات اللي في app.js: api, esc, money, isAdmin, $

const PAYMENT_LABEL = (t) => (t === "Credit" ? "آجل" : "نقدي");

const formatDate = (ts) =>
  new Date(ts).toLocaleString("en-GB", {
    timeZone: "Africa/Cairo",
    dateStyle: "medium",
    timeStyle: "short",
  });

/** رقم الفاتورة اللي بيتعرض: الرقم المحلي، أو آخر جزء من المعرّف لو الفاتورة قديمة */
const invoiceNumber = (inv) => {
  if (inv.no !== null && inv.no !== undefined) return inv.no;
  const parts = String(inv.ref ?? "").split("-");
  const last = parts[parts.length - 1];
  return /^\d+$/.test(last) ? last : inv.ref ?? "";
};

/** بيتنادى من app.js بعد ما التقرير يتحمّل */
async function loadInvoices(from, to) {
  const box = $("invoicesTable");
  try {
    const data = await api("invoices", { from, to });
    const rows = data.invoices || [];
    const adminCol = isAdmin() ? "<th>الكاشير</th>" : "";

    const body = rows.length
      ? rows.map((r) => `
          <tr class="clickable" data-invoice="${esc(r.id)}">
            <td>${esc(formatDate(r.date))}</td>
            <td>${esc(invoiceNumber(r))}</td>
            <td>${esc(r.customer)}</td>
            <td>${PAYMENT_LABEL(r.paymentType)}</td>
            <td>${money(r.total)}</td>
            ${isAdmin() ? `<td>${esc(r.cashier)}</td>` : ""}
          </tr>`).join("")
      : `<tr><td colspan="${isAdmin() ? 6 : 5}">لا توجد فواتير في الفترة دي</td></tr>`;

    box.innerHTML = `
      <thead><tr>
        <th>التاريخ</th><th>رقم الفاتورة</th><th>العميل</th><th>الدفع</th><th>الإجمالي</th>${adminCol}
      </tr></thead>
      <tbody>${body}</tbody>`;
  } catch (err) {
    box.innerHTML = "";
    $("reportMsg").textContent = err.message;
  }
}

/** فتح نافذة تفاصيل فاتورة */
async function openInvoice(id) {
  $("invoiceModal").hidden = false;
  $("invoiceDetail").innerHTML = "<p>جاري التحميل...</p>";

  try {
    const { invoice: inv, items, returns } = await api("invoice", { id });

    $("invoiceDetail").innerHTML = `
      <h2>فاتورة ${esc(invoiceNumber(inv))}</h2>
      <div class="inv-meta">
        <span><b>التاريخ:</b> ${esc(formatDate(inv.date))}</span>
        <span><b>العميل:</b> ${esc(inv.customer)}</span>
        <span><b>الكاشير:</b> ${esc(inv.cashier)}</span>
        <span><b>الدفع:</b> ${PAYMENT_LABEL(inv.paymentType)}</span>
      </div>

      <div class="table-wrap">
        <table>
          <thead><tr><th>الصنف</th><th>الكمية</th><th>السعر</th><th>الإجمالي</th></tr></thead>
          <tbody>
            ${items.map((i) => `
              <tr>
                <td>${esc(i.name)}</td>
                <td>${i.quantity}</td>
                <td>${money(i.unit_price)}</td>
                <td>${money(i.line_total)}</td>
              </tr>`).join("")}
          </tbody>
        </table>
      </div>

      <div class="inv-totals">
        <div>الإجمالي قبل الخصم: <b>${money(inv.subTotal)}</b></div>
        <div>الخصم: <b>${money(inv.discount)}</b></div>
        <div class="grand">الإجمالي: <b>${money(inv.total)} ج.م</b></div>
        <div>المدفوع: <b>${money(inv.paid)}</b></div>
      </div>

      ${returns.length ? returnsHtml(returns) : ""}
    `;
  } catch (err) {
    $("invoiceDetail").innerHTML = `<p class="msg error">${esc(err.message)}</p>`;
  }
}

function returnsHtml(list) {
  return `<h3>مرتجعات على الفاتورة</h3>` + list.map((r) => `
    <div class="ret">
      <div><b>${esc(formatDate(r.date))}</b> &mdash; إجمالي المرتجع: ${money(r.total)}</div>
      <ul>
        ${r.items.map((i) => `<li>${esc(i.name)} × ${i.quantity} = ${money(i.line_total)}</li>`).join("")}
      </ul>
    </div>`).join("");
}

function closeInvoice() {
  $("invoiceModal").hidden = true;
}

// ===== الأحداث: بتتربط بعد ما الصفحة كلها (و app.js) تتحمّل =====
document.addEventListener("DOMContentLoaded", () => {
  $("invoicesTable").addEventListener("click", (e) => {
    const tr = e.target.closest("tr[data-invoice]");
    if (tr) openInvoice(tr.dataset.invoice);
  });

  $("closeInvoice").addEventListener("click", closeInvoice);

  $("invoiceModal").addEventListener("click", (e) => {
    if (e.target.id === "invoiceModal") closeInvoice();
  });
});
