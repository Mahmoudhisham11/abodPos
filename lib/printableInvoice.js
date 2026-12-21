import { roundMoney, toJsDate } from './money';

export const PAYMENT_METHOD_LABELS = {
  cash: 'نقدي',
  wallet: 'محفظة',
  ajal: 'آجل',
};

export function paymentMethodLabel(method) {
  return PAYMENT_METHOD_LABELS[method] || 'نقدي';
}

/** تجهيز فاتورة محفوظة (sales / abodReports) للطباعة أو إعادة الطباعة بتاريخها الأصلي */
export function buildPrintableInvoice(invoice) {
  const items = Array.isArray(invoice?.items) ? invoice.items.map((item) => ({ ...item })) : [];
  const grossSubtotal =
    invoice?.grossSubtotal != null
      ? Number(invoice.grossSubtotal)
      : roundMoney(items.reduce((s, i) => s + (Number(i.unitPrice) || 0) * (Number(i.quantity) || 0), 0));
  const totalDiscount =
    invoice?.totalDiscount != null
      ? Number(invoice.totalDiscount)
      : roundMoney(
          items.reduce((s, i) => s + (Number(i.itemDiscount) || 0) * (Number(i.quantity) || 0), 0) +
            (Number(invoice?.discount) || 0)
        );
  const date = toJsDate(invoice?.date) || toJsDate(invoice?.createdAt);
  const total = Number(invoice?.total) || 0;
  const paidAmount = invoice?.paidAmount != null ? Number(invoice.paidAmount) : total;
  return {
    docType: 'sale',
    isReprint: true,
    invoiceNumber: invoice?.invoiceNumber,
    date: date ? date.toISOString() : null,
    cashierName: invoice?.cashierName || '',
    customerName: invoice?.customerName ?? '',
    customerPhone: invoice?.customerPhone ?? '',
    paymentMethod: invoice?.paymentMethod ?? 'cash',
    walletNumber: invoice?.walletNumber ?? '',
    items,
    grossSubtotal,
    totalDiscount,
    subtotal: Number(invoice?.subtotal) || total,
    total,
    paidAmount,
    tenderedAmount: invoice?.tenderedAmount != null ? Number(invoice.tenderedAmount) : paidAmount,
    changeAmount: Number(invoice?.changeAmount) || 0,
    remainingAmount: Number(invoice?.remainingAmount) || 0,
    returnedAmount: Number(invoice?.returnedAmount) || 0,
  };
}

/** حفظ المستند في localStorage وفتح صفحة الطباعة */
export function openPrintPage(printable, { newTab = true, router } = {}) {
  if (typeof window === 'undefined') return;
  localStorage.setItem('lastInvoice', JSON.stringify(printable));
  if (newTab) window.open('/resete', '_blank');
  else if (router) router.push('/resete');
  else window.location.href = '/resete';
}
