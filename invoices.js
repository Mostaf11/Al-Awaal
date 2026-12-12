
// ==========================================
// Invoices - ERP_AlAwaal
// ==========================================

const PAYMENT_LABEL = type =>
  type === "Credit" ? "آجل" : "نقدي";

const formatDate = ts =>
  new Date(ts).toLocaleString("ar-EG", {
    timeZone: "Africa/Cairo",
    dateStyle: "medium",
    timeStyle: "short",
  });

// ==========================================
// Load invoices
// ==========================================

async function loadInvoices(from, to) {
  try {
    const data = await api("invoices", { from, to });

    if (typeof renderInvoicesTable === "function") {
      renderInvoicesTable(data.invoices || []);
    }
  } catch (err) {
    $("invoicesTable").innerHTML = "";
    $("reportMsg").textContent = err.message;
  }
}

// ==========================================
// Invoice details
// ==========================================

async function openInvoice(id) {
  $("invoiceModal").hidden = false;
  $("invoiceDetail").innerHTML = "<p>جاري تحميل الفاتورة...</p>";

  try {
    const data = await api("invoice", { id });

    const inv = data.invoice;
    const items = data.items || [];
    const returns = data.returns || [];

    $("invoiceDetail").innerHTML = `
      <h2>فاتورة رقم ${esc(inv.no)}</h2>

      <div class="inv-meta">
        <span>
          <b>التاريخ:</b>
          ${esc(formatDate(inv.date))}
        </span>

        <span>
          <b>العميل:</b>
          ${esc(inv.customer)}
        </span>

        <span>
          <b>الكاشير:</b>
          ${esc(inv.cashier)}
        </span>

        <span>
          <b>طريقة الدفع:</b>
          ${PAYMENT_LABEL(inv.paymentType)}
        </span>
      </div>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>الصنف</th>
              <th>الكمية</th>
              <th>المرتجع</th>
              <th>سعر الوحدة</th>
              <th>الإجمالي</th>
            </tr>
          </thead>

          <tbody>
            ${items.map(item => `
              <tr>
                <td>${esc(item.name)}</td>
                <td>${item.quantity}</td>
                <td>${item.returned || 0}</td>
                <td>${money(item.unit_price)}</td>
                <td>${money(item.line_total)}</td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>

      <div class="inv-totals">
        <div>
          الإجمالي قبل الخصم:
          <b>${money(inv.subTotal)} ج.م</b>
        </div>

        <div>
          الخصم:
          <b>${money(inv.discount)} ج.م</b>
        </div>

        <div class="grand">
          الإجمالي:
          <b>${money(inv.total)} ج.م</b>
        </div>

        <div>
          المدفوع:
          <b>${money(inv.paid)} ج.م</b>
        </div>

        <div>
          المتبقي:
          <b>${money(Number(inv.total) - Number(inv.paid))} ج.م</b>
        </div>
      </div>

      ${returns.length ? returnsHtml(returns) : ""}
    `;

  } catch (err) {
    $("invoiceDetail").innerHTML = `
      <p class="msg error">${esc(err.message)}</p>
    `;
  }
}

// ==========================================
// Returns
// ==========================================

function returnsHtml(list) {
  return `
    <h3>مرتجعات الفاتورة</h3>

    ${list.map(r => `
      <div class="ret">

        <div>
          <b>${esc(formatDate(r.date))}</b>
          —
          إجمالي المرتجع:
          ${money(r.total)} ج.م
        </div>

        <ul>
          ${r.items.map(item => `
            <li>
              ${esc(item.name)}
              × ${item.quantity}
              = ${money(item.line_total)} ج.م
            </li>
          `).join("")}
        </ul>

      </div>
    `).join("")}
  `;
}

// ==========================================
// Modal
// ==========================================

function closeInvoice() {
  $("invoiceModal").hidden = true;
  $("invoiceDetail").innerHTML = "";
}

$("invoicesTable").addEventListener("click", e => {
  const row = e.target.closest("tr[data-invoice]");

  if (row) {
    openInvoice(Number(row.dataset.invoice));
  }
});

$("closeInvoice").addEventListener("click", closeInvoice);

$("invoiceModal").addEventListener("click", e => {
  if (e.target.id === "invoiceModal") {
    closeInvoice();
  }
});
