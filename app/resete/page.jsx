'use client';
import { useEffect, useRef, useState } from "react";
import styles from "./styles.module.css";
import { useRouter } from "next/navigation";
import JsBarcode from 'jsbarcode';

function Resete() {
  const router = useRouter();
  const [invoice, setInvoice] = useState(null);
  const [currentDate, setCurrentDate] = useState("");
  const [shopName, setShopName] = useState("");
  const invoiceBarcodeRef = useRef(null);

  const formatNumber = (value) => {
    const num = Number(value) || 0;
    return new Intl.NumberFormat("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(num);
  };

  const calculateInvoiceDiscount = (invoiceData) => {
    if (!invoiceData) return 0;
    const itemDiscounts = Array.isArray(invoiceData.items)
      ? invoiceData.items.reduce((sum, item) => {
          const perUnitDiscount = Number(item.itemDiscount) || 0;
          const quantity = Number(item.quantity) || 0;
          return sum + perUnitDiscount * quantity;
        }, 0)
      : 0;

    const invoiceDiscount = Number(invoiceData.discount) || 0;
    return itemDiscounts + invoiceDiscount;
  };

  useEffect(() => {
    const lastInvoice = localStorage.getItem("lastInvoice");
    if (lastInvoice) setInvoice(JSON.parse(lastInvoice));
    setShopName(localStorage.getItem("shop") || "");

    const today = new Date();
    setCurrentDate(
      today.toLocaleDateString("ar-EG", {
        year: "numeric",
        month: "long",
        day: "numeric",
      })
    );
  }, []);

  useEffect(() => {
    if (!invoiceBarcodeRef.current || !invoice?.invoiceNumber) return;

    try {
      JsBarcode(invoiceBarcodeRef.current, String(invoice.invoiceNumber), {
        format: 'CODE128',
        width: 1.45,
        height: 52,
        displayValue: false,
        margin: 0
      });
    } catch (error) {
      console.error('Error generating invoice barcode:', error);
    }
  }, [invoice?.invoiceNumber]);

  const handlePrint = () => {
    if (!invoice) return alert("لا توجد فاتورة للطباعة");
    
    // إضافة style مباشر قبل الطباعة للتأكد من التوسيط
    const style = document.createElement('style');
    style.id = 'print-invoice-style';
    style.textContent = `
      @media print {
        @page {
          size: 80mm auto;
          margin: 0;
        }
        html, body {
          width: 80mm !important;
          max-width: 80mm !important;
          margin: 0 auto !important;
          padding: 0 !important;
          background: #ffffff !important;
        }
        .invoice-print-root {
          width: 80mm !important;
          max-width: 80mm !important;
          margin: 0 auto !important;
          padding: 0 !important;
          height: auto !important;
        }
        .qrContainer canvas {
          display: block !important;
          visibility: visible !important;
          opacity: 1 !important;
        }
      }
    `;
    
    // إزالة style قديم إذا كان موجود
    const oldStyle = document.getElementById('print-invoice-style');
    if (oldStyle) {
      document.head.removeChild(oldStyle);
    }
    
    document.head.appendChild(style);
    
    // انتظار قليل ثم الطباعة
    setTimeout(() => {
      window.print();
      
      // إزالة style بعد الطباعة
      setTimeout(() => {
        const styleToRemove = document.getElementById('print-invoice-style');
        if (styleToRemove) {
          document.head.removeChild(styleToRemove);
        }
      }, 1000);
    }, 100);
  };

  if (!invoice) {
    return <div className={styles.resete}>لا توجد فاتورة</div>;
  }

  return (
    <div className={`${styles.resete} invoice-print-root`}>
      {/* Navigation button - hidden when printing */}
      <button onClick={() => router.push('/')} className={styles.btnBack}>
        رجوع
      </button>

      {/* Invoice Container */}
      <div className={styles.invoice}>
        {/* Header Section */}
        <div className={styles.header}>
          <div className={styles.logoPlaceholder}>
            <span>{shopName || "فرع"}</span>
          </div>
          <h1 className={styles.invoiceTitle}>فاتورة مبيعات</h1>
        </div>

        {/* Invoice Details Section */}
        <div className={styles.invoiceDetails}>
          <div className={styles.detailRow}>
            <span className={styles.detailLabel}>رقم الفاتورة:</span>
            <span className={styles.detailValue}>{invoice.invoiceNumber || 'غير متوفر'}</span>
          </div>
          <div className={styles.detailRow}>
            <span className={styles.detailLabel}>التاريخ:</span>
            <span className={styles.detailValue}>{currentDate}</span>
          </div>
        </div>

        <div className={styles.invoiceBarcodeBlock}>
          <div className={styles.invoiceBarcodeTitle}>باركود الفاتورة</div>
          <svg ref={invoiceBarcodeRef} className={styles.invoiceBarcodeSvg}></svg>
          <div className={styles.invoiceBarcodeText}>{invoice.invoiceNumber || '—'}</div>
        </div>

        {/* Customer Details Section */}
        <div className={styles.customerDetails}>
          <div className={styles.sectionTitle}>بيانات العميل</div>
          <div className={styles.detailRow}>
            <span className={styles.detailLabel}>الاسم:</span>
            <span className={styles.detailValue}>{invoice.customerName || 'غير معروف'}</span>
          </div>
        </div>

        {/* Items Table */}
        <div className={styles.tableContainer}>
          <table className={styles.itemsTable}>
            <thead>
              <tr>
                <th>اسم المنتج</th>
                <th>الكمية</th>
                <th>السعر</th>
                <th>الإجمالي</th>
              </tr>
            </thead>
            <tbody>
              {invoice.items && invoice.items.length > 0 ? (
                invoice.items.map((item, index) => {
                  const itemTotal = (item.totalPrice || item.unitPrice * (item.quantity || 0) || 0);
                  return (
                    <tr key={item.productId || index}>
                      <td className={styles.productNameCell}>{item.productName || item.name || '—'}</td>
                      <td>{item.quantity || 0}</td>
                      <td className={styles.priceCell}>{formatNumber(item.unitPrice || item.finalPrice || 0)} ج.م</td>
                      <td className={styles.priceCell}>{formatNumber(itemTotal)} ج.م</td>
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
        </div>

        {/* Total Section */}
        <div className={styles.totalSection}>
          <div className={styles.totalRow}>
            <span className={styles.totalLabel}>عدد الأصناف:</span>
            <span className={styles.totalValue}>{invoice.items?.length || 0}</span>
          </div>
          <div className={styles.totalRow}>
            <span className={styles.totalLabel}>الخصم:</span>
            <span className={styles.totalValue}>{formatNumber(calculateInvoiceDiscount(invoice))} ج.م</span>
          </div>
          <div className={styles.totalRow}>
            <span className={styles.totalLabel}>الإجمالي الكلي:</span>
            <span className={styles.totalAmount}>{formatNumber(invoice.total || 0)} ج.م</span>
          </div>
        </div>

        {/* Footer */}
        <div className={styles.footer}>
          <p className={styles.footerText}>شكراً لتعاملكم معنا</p>
        </div>
      </div>

      {/* Print Button - hidden when printing */}
      <div className={styles.btn}>
        <button onClick={handlePrint} className={styles.printBtn}>
          طباعة الفاتورة
        </button>
      </div>
    </div>
  );
}

export default Resete;
