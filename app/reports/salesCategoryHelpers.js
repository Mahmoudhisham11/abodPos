/** أنواع أصناف الفاتورة كما في المخزون / Cart */
export function normalizeItemType(type) {
  return type === 'phone' ? 'phone' : 'accessory';
}

/**
 * إجمالي المبيعات وصافي ربح الأسطر لمستند فاتورة تقرير واحد.
 * عند filter === 'all' نستخدم حقول الفاتورة الإجمالية.
 */
export function getCategoryTotalsFromInvoice(row, filter) {
  if (filter === 'all') {
    return {
      total: Number(row.total) || 0,
      profit: Number(row.totalProfit) || 0,
    };
  }
  const items = Array.isArray(row.items) ? row.items : [];
  let total = 0;
  let profit = 0;
  for (const item of items) {
    if (normalizeItemType(item?.type) !== filter) continue;
    total += Number(item.totalPrice) || 0;
    profit += Number(item.profit) || 0;
  }
  return { total, profit };
}

/** هل تُعرض الفاتورة في الجدول تحت الفلتر (أصناف ذلك النوع فقط لها مبيعات) */
export function invoiceMatchesSalesCategoryFilter(row, filter) {
  if (filter === 'all') return true;
  const { total } = getCategoryTotalsFromInvoice(row, filter);
  return total > 0;
}

/**
 * تجميع للكارت العلوي: إجمالي مبيعات الأسطر المطابقة، وربح الأسطر، وعدد الفواتير التي لها مبيعات في هذا القسم.
 */
export function aggregateSalesByCategory(rows, filter) {
  if (filter === 'all') {
    let totalSales = 0;
    let totalProfitFromLines = 0;
    const invoiceCount = rows.length;
    for (const row of rows) {
      totalSales += Number(row.total) || 0;
      totalProfitFromLines += Number(row.totalProfit) || 0;
    }
    return { totalSales, totalProfitFromLines, invoiceCount };
  }
  let totalSales = 0;
  let totalProfitFromLines = 0;
  let invoiceCount = 0;
  for (const row of rows) {
    const { total, profit } = getCategoryTotalsFromInvoice(row, filter);
    if (total > 0) {
      totalSales += total;
      totalProfitFromLines += profit;
      invoiceCount += 1;
    }
  }
  return { totalSales, totalProfitFromLines, invoiceCount };
}

/**
 * ترتيب المنتجات حسب إجمالي الكمية المباعة في الفترة (فواتير التقارير).
 * @param {string} categoryFilter 'all' | 'phone' | 'accessory' — نفس فلتر أقسام المنتجات
 */
export function aggregateTopSellingProducts(salesRows, categoryFilter = 'all', limit = 4) {
  const map = new Map();

  function itemKey(item) {
    const pid = item?.productId;
    if (pid != null && String(pid).trim() !== '') return `id:${String(pid)}`;
    const code = item?.productCode != null ? String(item.productCode) : '';
    const name = String(item?.productName || '').trim();
    return `fallback:${code}|${name}`;
  }

  function includeItem(item) {
    if (categoryFilter === 'all') return true;
    return normalizeItemType(item?.type) === categoryFilter;
  }

  for (const row of salesRows) {
    const items = Array.isArray(row.items) ? row.items : [];
    for (const item of items) {
      if (!includeItem(item)) continue;
      const qty = Number(item.quantity);
      const quantity = Number.isFinite(qty) ? qty : 0;
      const revenue = Number(item.totalPrice) || 0;
      const lineProfit = Number(item.profit) || 0;
      if (quantity <= 0 && revenue <= 0 && lineProfit <= 0) continue;

      const key = itemKey(item);
      const prev = map.get(key) || {
        productCode: item.productCode,
        productName: item.productName || '—',
        type: normalizeItemType(item?.type),
        quantitySold: 0,
        revenue: 0,
        profit: 0,
      };
      prev.quantitySold += quantity;
      prev.revenue += revenue;
      prev.profit += lineProfit;
      if (prev.productName === '—' && item.productName) prev.productName = item.productName;
      if (prev.productCode == null && item.productCode != null) prev.productCode = item.productCode;
      map.set(key, prev);
    }
  }

  return Array.from(map.values())
    .sort((a, b) => b.quantitySold - a.quantitySold || b.revenue - a.revenue)
    .slice(0, limit);
}
