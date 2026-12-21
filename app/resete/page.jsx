'use client';
import { useEffect, useRef, useState } from "react";
import styles from "./styles.module.css";
import { useRouter } from "next/navigation";
import JsBarcode from 'jsbarcode';
import { db } from "@/app/firebase";
import { formatMoney, roundMoney, toJsDate } from "@/lib/money";
import { paymentMethodLabel } from "@/lib/printableInvoice";
import { EMPTY_RECEIPT_SETTINGS, loadReceiptSettings } from "@/lib/receiptSettings";

const formatDateTime = (date) => {
  if (!date) return '—';
  const d = date.toLocaleDateString("ar-EG", { year: "numeric", month: "2-digit", day: "2-digit" });
  const t = date.toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" });
  return `${d} - ${t}`;
};

const addMonths = (date, months) => {
  const d = new Date(date.getTime());
  d.setMonth(d.getMonth() + months);
  return d;
};

const unitFinalPrice = (item) => {
  if (item.finalPrice != null && Number.isFinite(Number(item.finalPrice))) return Number(item.finalPrice);
  return (Number(item.unitPrice) || 0) - (Number(item.itemDiscount) || 0);
};

function Resete() {
  const router = useRouter();
  const [invoice, setInvoice] = useState(null);
  const [shopName, setShopName] = useState("");
  const [receipt, setReceipt] = useState(EMPTY_RECEIPT_SETTINGS);
  const invoiceBarcodeRef = useRef(null);

  useEffect(() => {
    try {
      const lastInvoice = localStorage.getItem("lastInvoice");
      if (lastInvoice) setInvoice(JSON.parse(lastInvoice));
    } catch (error) {
      console.error('Invalid lastInvoice', error);
    }
    const shop = localStorage.getItem("shop") || "";
    setShopName(shop);
    loadReceiptSettings(db, shop).then(setReceipt);
  }, []);

  const isReturn = invoice?.docType === 'return';
  const barcodeValue = isReturn ? invoice?.returnNumber && `R${invoice.returnNumber}` : invoice?.invoiceNumber;

  useEffect(() => {
    if (!invoiceBarcodeRef.current || !barcodeValue) return;

    try {
      JsBarcode(invoiceBarcodeRef.current, String(barcodeValue), {
        format: 'CODE128',
        width: 2,
        height: 45,
        displayValue: false,
        // Quiet zone = 10 modules على كل جنب (معيار CODE128) عشان السكانر يقرأ بسهولة
        margin: 20,
        background: '#ffffff',
        lineColor: '#000000',
      });
    } catch (error) {
      console.error('Error generating invoice barcode:', error);
    }
  }, [barcodeValue]);

  const handlePrint = () => {
    if (!invoice) return alert("لا توجد فاتورة للطباعة");
    window.print();
  };

  if (!invoice) {
    return <div className={styles.resete}>لا توجد فاتورة</div>;
  }

  // تاريخ الفاتورة الحقيقي (مش تاريخ الطباعة) — مهم في إعادة الطباعة والضمان
  const invoiceDate = toJsDate(invoice.date) || new Date();
  const items = Array.isArray(invoice.items) ? invoice.items : [];
  const total = Number(invoice.total) || 0;
  const grossSubtotal =
    invoice.grossSubtotal != null
      ? Number(invoice.grossSubtotal)
      : roundMoney(items.reduce((s, i) => s + (Number(i.unitPrice) || 0) * (Number(i.quantity) || 0), 0));
  const totalDiscount =
    invoice.totalDiscount != null
      ? Number(invoice.totalDiscount)
      : roundMoney(items.reduce((s, i) => s + (Number(i.itemDiscount) || 0) * (Number(i.quantity) || 0), 0) + (Number(invoice.discount) || 0));
  const totalPieces = items.reduce((s, i) => s + (Number(i.quantity) || 0), 0);
  const headerName = receipt.shopDisplayName || shopName || 'المحل';

  return (
    <div className={`${styles.resete} invoice-print-root`}>
      {/* Navigation button - hidden when printing */}
      <button onClick={() => router.push('/')} className={styles.btnBack}>
        رجوع
      </button>

      <div className={styles.invoice}>
        {/* رأس الفاتورة: بيانات المحل */}
        <div className={styles.header}>
          <div className={styles.shopName}>{headerName}</div>
          {receipt.address && <div className={styles.shopLine}>{receipt.address}</div>}
          {receipt.phone && <div className={styles.shopLine}>ت: <span dir="ltr">{receipt.phone}</span></div>}
          {receipt.taxNumber && <div className={styles.shopLine}>رقم التسجيل الضريبي: {receipt.taxNumber}</div>}
          {receipt.commercialRegister && <div className={styles.shopLine}>س.ت: {receipt.commercialRegister}</div>}
          <h1 className={styles.invoiceTitle}>{isReturn ? 'إشعار مرتجع' : 'فاتورة مبيعات'}</h1>
          {invoice.isReprint && <div className={styles.reprintTag}>نسخة مُعاد طباعتها</div>}
        </div>

        {/* بيانات الفاتورة */}
        <div className={styles.section}>
          {isReturn ? (
            <>
              <div className={styles.row}><span>رقم المرتجع:</span><strong dir="ltr">{invoice.returnNumber}</strong></div>
              <div className={styles.row}><span>على فاتورة رقم:</span><strong dir="ltr">{invoice.invoiceNumber}</strong></div>
            </>
          ) : (
            <div className={styles.row}><span>رقم الفاتورة:</span><strong dir="ltr">{invoice.invoiceNumber || '—'}</strong></div>
          )}
          <div className={styles.row}><span>التاريخ:</span><span>{formatDateTime(invoiceDate)}</span></div>
          {invoice.cashierName && <div className={styles.row}><span>الكاشير:</span><span>{invoice.cashierName}</span></div>}
          {(invoice.customerName || invoice.customerPhone) && (
            <>
              {invoice.customerName && <div className={styles.row}><span>العميل:</span><span>{invoice.customerName}</span></div>}
              {invoice.customerPhone && <div className={styles.row}><span>موبايل العميل:</span><span dir="ltr">{invoice.customerPhone}</span></div>}
            </>
          )}
        </div>

        {/* الأصناف */}
        <table className={styles.itemsTable}>
          <thead>
            <tr>
              <th className={styles.colName}>الصنف</th>
              <th className={styles.colQty}>كمية</th>
              <th className={styles.colPrice}>السعر</th>
              <th className={styles.colTotal}>الإجمالي</th>
            </tr>
          </thead>
          <tbody>
            {items.length > 0 ? (
              items.map((item, index) => {
                const qty = Number(item.quantity) || 0;
                const finalPrice = unitFinalPrice(item);
                const lineTotal = item.totalPrice != null ? Number(item.totalPrice) : finalPrice * qty;
                const hasDiscount = !isReturn && (Number(item.itemDiscount) || 0) > 0;
                const serial = item.serial && item.serial !== '0' ? item.serial : '';
                const warrantyMonths = Number(item.warrantyMonths) || 0;
                const details = [];
                if (serial) details.push(`IMEI: ${serial}`);
                if (item.storage && item.storage !== '0') details.push(`المساحة: ${item.storage}`);
                if (item.battery && item.battery !== '0') details.push(`البطارية: ${item.battery}`);
                if (item.type === 'phone' && item.box !== undefined) details.push(item.box ? 'بالكرتونة' : 'بدون كرتونة');
                return (
                  <tr key={`${item.productId || 'i'}-${index}`}>
                    <td className={styles.colName}>
                      <div className={styles.itemName}>{item.productName || item.name || '—'}</div>
                      {details.length > 0 && <div className={styles.itemDetails}>{details.join(' | ')}</div>}
                      {!isReturn && warrantyMonths > 0 && (
                        <div className={styles.itemDetails}>
                          ضمان {warrantyMonths} شهر حتى {addMonths(invoiceDate, warrantyMonths).toLocaleDateString('ar-EG')}
                        </div>
                      )}
                      {hasDiscount && (
                        <div className={styles.itemDetails}>
                          قبل الخصم {formatMoney(item.unitPrice)} - خصم {formatMoney(item.itemDiscount)}
                        </div>
                      )}
                    </td>
                    <td className={styles.colQty}>{qty}</td>
                    {/* السعر بعد الخصم، فالسعر × الكمية = الإجمالي */}
                    <td className={styles.colPrice}>{formatMoney(finalPrice)}</td>
                    <td className={styles.colTotal}>{formatMoney(lineTotal)}</td>
                  </tr>
                );
              })
            ) : (
              <tr>
                <td colSpan={4} className={styles.emptyCell}>لا توجد منتجات</td>
              </tr>
            )}
          </tbody>
        </table>

        {/* الإجماليات */}
        <div className={styles.section}>
          <div className={styles.row}><span>عدد القطع:</span><span>{totalPieces}</span></div>
          {!isReturn && totalDiscount > 0 && (
            <>
              <div className={styles.row}><span>الإجمالي قبل الخصم:</span><span>{formatMoney(grossSubtotal)} ج.م</span></div>
              <div className={styles.row}><span>الخصم:</span><span>-{formatMoney(totalDiscount)} ج.م</span></div>
            </>
          )}
          <div className={`${styles.row} ${styles.grandTotal}`}>
            <span>{isReturn ? 'المبلغ المردود للعميل:' : 'الإجمالي المستحق:'}</span>
            <span>{formatMoney(total)} ج.م</span>
          </div>
        </div>

        {/* بيانات الدفع */}
        {!isReturn && (
          <div className={styles.section}>
            <div className={styles.row}><span>طريقة الدفع:</span><span>{paymentMethodLabel(invoice.paymentMethod)}</span></div>
            {invoice.paymentMethod === 'wallet' && invoice.walletNumber && (
              <div className={styles.row}><span>رقم المحفظة:</span><span dir="ltr">{invoice.walletNumber}</span></div>
            )}
            {invoice.tenderedAmount != null && (
              <div className={styles.row}><span>المدفوع:</span><span>{formatMoney(invoice.tenderedAmount)} ج.م</span></div>
            )}
            {Number(invoice.changeAmount) > 0 && (
              <div className={styles.row}><span>الباقي للعميل:</span><span>{formatMoney(invoice.changeAmount)} ج.م</span></div>
            )}
            {Number(invoice.remainingAmount) > 0 && (
              <div className={`${styles.row} ${styles.dueRow}`}><span>المتبقي على العميل (آجل):</span><span>{formatMoney(invoice.remainingAmount)} ج.م</span></div>
            )}
            {Number(invoice.returnedAmount) > 0 && (
              <div className={styles.row}><span>مرتجعات على الفاتورة:</span><span>-{formatMoney(invoice.returnedAmount)} ج.م</span></div>
            )}
          </div>
        )}

        {/* باركود الفاتورة — بيتعمله سكان في شاشة المرتجعات */}
        {barcodeValue && (
          <div className={styles.barcodeBlock}>
            <svg ref={invoiceBarcodeRef} className={styles.barcodeSvg}></svg>
            <div className={styles.barcodeText} dir="ltr">{barcodeValue}</div>
          </div>
        )}

        {/* الذيل: سياسة الاستبدال */}
        <div className={styles.footer}>
          {!isReturn && receipt.footerNote && <p className={styles.policy}>{receipt.footerNote}</p>}
          {isReturn && <p className={styles.policy}>توقيع العميل باستلام المبلغ: ....................</p>}
          <p className={styles.thanks}>شكراً لتعاملكم معنا</p>
        </div>
      </div>

      {/* Print Button - hidden when printing */}
      <div className={styles.btn}>
        <button onClick={handlePrint} className={styles.printBtn}>
          {isReturn ? 'طباعة إشعار المرتجع' : 'طباعة الفاتورة'}
        </button>
      </div>
    </div>
  );
}

export default Resete;
