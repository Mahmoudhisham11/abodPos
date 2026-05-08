export default function ProductsListPrintContent({
  products,
  shop,
  filterDescription,
  printedAt,
  formatNumber,
  stats
}) {
  const itemCount = products?.length ?? 0;
  const totalQty = stats?.totalQuantity ?? 0;
  const totalBuy = stats?.totalBuyPrice ?? 0;
  const totalSell = stats?.totalSellPrice ?? 0;

  return (
    <>
      <h1 className="products-list-print-title">قائمة المنتجات</h1>
      <p className="products-list-print-shop">{shop || '—'}</p>
      <div className="products-list-print-meta">
        <div>الفلتر: {filterDescription || '—'}</div>
        <div>تاريخ الطباعة: {printedAt || '—'}</div>
      </div>
      <div className="products-list-print-table-wrap">
        <table className="products-list-print-table">
          <thead>
            <tr>
              <th className="col-code">الكود</th>
              <th>الاسم</th>
              <th>النوع</th>
              <th className="col-qty">الكمية</th>
              <th>جملة</th>
              <th>بيع</th>
            </tr>
          </thead>
          <tbody>
            {(products || []).map((product) => (
              <tr key={product.id}>
                <td className="col-code">{product.code ?? '—'}</td>
                <td>{product.name || '—'}</td>
                <td>{product.type === 'phone' ? 'موبايل' : 'أكسسوار'}</td>
                <td className="col-qty">{product.quantity ?? 0}</td>
                <td>{formatNumber(product.buyPrice || 0)}</td>
                <td>{formatNumber(product.sellPrice || 0)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="products-list-print-summary">
        <div>
          <span>عدد الأصناف</span>
          <span>{itemCount}</span>
        </div>
        <div>
          <span>إجمالي القطع</span>
          <span>{totalQty.toLocaleString('en-US')}</span>
        </div>
        <div>
          <span>إجمالي سعر الجملة</span>
          <span>{formatNumber(totalBuy)} ج.م</span>
        </div>
        <div>
          <span>إجمالي سعر البيع</span>
          <span>{formatNumber(totalSell)} ج.م</span>
        </div>
      </div>
    </>
  );
}
