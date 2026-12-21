'use client';
import { useState, useEffect, useRef } from 'react';
import { db } from '@/app/firebase';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { toJsDate } from '@/lib/money';
import { buildPrintableInvoice, openPrintPage, paymentMethodLabel } from '@/lib/printableInvoice';
import { buildPrintableReturn, itemFinalUnitPrice, processItemReturn, returnableQuantity } from '@/lib/returns';
import { HiOutlineSearch, HiOutlineEye } from 'react-icons/hi';
import { HiOutlineReceiptPercent, HiOutlineArrowUturnLeft, HiOutlinePrinter } from 'react-icons/hi2';
import styles from './Invoices.module.css';

export default function Invoices() {
  const [invoices, setInvoices] = useState([]);
  const [filteredInvoices, setFilteredInvoices] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedInvoice, setSelectedInvoice] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [returnItem, setReturnItem] = useState(null);
  const [returnQuantity, setReturnQuantity] = useState(1);
  const [showReturnModal, setShowReturnModal] = useState(false);
  const [isProcessingReturn, setIsProcessingReturn] = useState(false);
  const [notification, setNotification] = useState({ show: false, message: '', type: 'success' });
  const notificationTimerRef = useRef(null);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [confirmMessage, setConfirmMessage] = useState('');
  const [confirmCallback, setConfirmCallback] = useState(null);

  const shop = typeof window !== 'undefined' ? localStorage.getItem('shop') : '';

  // متابعة فواتير اليوم لحظياً (onSnapshot) بدل إعادة قراءة كل الفواتير كل 3 ثواني
  useEffect(() => {
    if (!shop) {
      setIsLoading(false);
      return undefined;
    }

    const q = query(collection(db, 'sales'), where('shop', '==', shop));
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const invoicesList = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
        // ترتيب حسب التاريخ (الأحدث أولاً)
        invoicesList.sort((a, b) => {
          const dateA = toJsDate(a.date)?.getTime() ?? toJsDate(a.createdAt)?.getTime() ?? 0;
          const dateB = toJsDate(b.date)?.getTime() ?? toJsDate(b.createdAt)?.getTime() ?? 0;
          return dateB - dateA;
        });
        setInvoices(invoicesList);
        // تحديث الفاتورة المفتوحة لو اتغيرت (مثلاً بعد مرتجع)
        setSelectedInvoice((current) =>
          current ? invoicesList.find((inv) => inv.id === current.id) || null : current
        );
        setIsLoading(false);
      },
      (error) => {
        console.error('Error fetching invoices:', error);
        setIsLoading(false);
      }
    );

    return () => unsubscribe();
  }, [shop]);

  // البحث برقم الفاتورة
  useEffect(() => {
    if (!searchQuery.trim()) {
      setFilteredInvoices(invoices);
      return;
    }

    const queryText = searchQuery.trim().toLowerCase();
    const filtered = invoices.filter(invoice => {
      const invoiceNumber = invoice.invoiceNumber?.toString() || '';
      const customer = (invoice.customerName || '').toLowerCase();
      const serialMatch = Array.isArray(invoice.items) && invoice.items.some((it) => it?.serial && String(it.serial).includes(queryText));
      return invoiceNumber.includes(queryText) || customer.includes(queryText) || serialMatch;
    });
    setFilteredInvoices(filtered);
  }, [searchQuery, invoices]);

  // إخفاء الإشعار تلقائياً بعد 1.5 ثانية
  useEffect(() => {
    if (notification.show) {
      if (notificationTimerRef.current) {
        clearTimeout(notificationTimerRef.current);
        notificationTimerRef.current = null;
      }

      notificationTimerRef.current = setTimeout(() => {
        setNotification({ show: false, message: '', type: 'success' });
        notificationTimerRef.current = null;
      }, 1500);

      return () => {
        if (notificationTimerRef.current) {
          clearTimeout(notificationTimerRef.current);
          notificationTimerRef.current = null;
        }
      };
    }
  }, [notification.show]);

  // دوال الإشعارات
  const showNotification = (message, type = 'success') => {
    if (notificationTimerRef.current) {
      clearTimeout(notificationTimerRef.current);
      notificationTimerRef.current = null;
    }
    setNotification({ show: true, message, type });
  };

  const hideNotification = () => {
    if (notificationTimerRef.current) {
      clearTimeout(notificationTimerRef.current);
      notificationTimerRef.current = null;
    }
    setNotification({ show: false, message: '', type: 'success' });
  };

  // دوال التأكيد المخصص
  const showConfirm = (message, callback) => {
    setConfirmMessage(message);
    setConfirmCallback(() => callback);
    setShowConfirmModal(true);
  };

  const handleConfirm = () => {
    if (confirmCallback) {
      confirmCallback();
    }
    setShowConfirmModal(false);
    setConfirmMessage('');
    setConfirmCallback(null);
  };

  const handleCancelConfirm = () => {
    setShowConfirmModal(false);
    setConfirmMessage('');
    setConfirmCallback(null);
  };

  // تنسيق التاريخ
  const formatDate = (date) => {
    if (!date) return 'غير محدد';

    try {
      let dateObj;
      if (date.toDate) {
        // Firebase Timestamp
        dateObj = date.toDate();
      } else if (date instanceof Date) {
        dateObj = date;
      } else {
        dateObj = new Date(date);
      }

      const day = dateObj.getDate().toString().padStart(2, '0');
      const month = (dateObj.getMonth() + 1).toString().padStart(2, '0');
      const year = dateObj.getFullYear();
      const hours = dateObj.getHours().toString().padStart(2, '0');
      const minutes = dateObj.getMinutes().toString().padStart(2, '0');

      return `${day}/${month}/${year} ${hours}:${minutes}`;
    } catch (error) {
      return 'غير محدد';
    }
  };

  // تنسيق الأرقام (بالإنجليزية)
  const formatNumber = (num) => {
    return new Intl.NumberFormat('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    }).format(num);
  };

  const calculateInvoiceDiscount = (invoice) => {
    if (!invoice) return 0;
    const itemsDiscount = Array.isArray(invoice.items)
      ? invoice.items.reduce((sum, item) => {
          const perUnitDiscount = Number(item.itemDiscount) || 0;
          const qty = Number(item.quantity) || 0;
          return sum + (perUnitDiscount * qty);
        }, 0)
      : 0;

    const invoiceLevelDiscount = Number(invoice.discount) || 0;
    return itemsDiscount + invoiceLevelDiscount;
  };

  // فتح modal عرض التفاصيل
  const handleViewInvoice = (invoice) => {
    setSelectedInvoice(invoice);
  };

  // إغلاق modal
  const handleCloseModal = () => {
    setSelectedInvoice(null);
  };

  const handleReprintInvoice = () => {
    if (typeof window === 'undefined') return;
    if (!selectedInvoice) {
      showNotification('❌ لا توجد فاتورة للطباعة', 'error');
      return;
    }
    if (!selectedInvoice.items || !Array.isArray(selectedInvoice.items) || selectedInvoice.items.length === 0) {
      showNotification('❌ لا توجد أصناف في الفاتورة للطباعة', 'error');
      return;
    }

    try {
      openPrintPage(buildPrintableInvoice(selectedInvoice), { newTab: true });
    } catch (err) {
      console.error('Reprint invoice:', err);
      showNotification('❌ تعذر تجهيز الفاتورة للطباعة', 'error');
    }
  };

  // فتح modal المرتجع
  const handleReturnItem = (item, index) => {
    if (returnableQuantity(item) < 1) {
      showNotification('❌ تم إرجاع كل الكمية من هذا الصنف بالفعل', 'error');
      return;
    }
    setReturnItem({ ...item, index });
    setReturnQuantity(1);
    setShowReturnModal(true);
  };

  // إغلاق modal المرتجع
  const handleCloseReturnModal = () => {
    setShowReturnModal(false);
    setReturnItem(null);
    setReturnQuantity(1);
  };

  // تأكيد المرتجع
  const confirmReturn = () => {
    if (!returnItem || !selectedInvoice) return;

    const maxQty = returnableQuantity(returnItem);
    if (returnQuantity < 1 || returnQuantity > maxQty) {
      showNotification('❌ الكمية المدخلة غير صحيحة', 'error');
      return;
    }

    const amount = itemFinalUnitPrice(returnItem) * returnQuantity;
    const confirmMsg = `هل أنت متأكد من إرجاع ${returnQuantity} قطعة من "${returnItem.productName}"؟\nسيتم إرجاع ${formatNumber(amount)} ج.م للعميل وإرجاع القطعة للمخزن وطباعة إشعار مرتجع.`;

    showConfirm(confirmMsg, async () => {
      await processReturn();
    });
  };

  // معالجة المرتجع (Transaction واحدة: مخزون + تسجيل على الفاتورة + قيد المرتجع)
  const processReturn = async () => {
    if (!returnItem || !selectedInvoice) return;

    setIsProcessingReturn(true);
    const cashierName = typeof window !== 'undefined' ? localStorage.getItem('userName') || '' : '';

    try {
      const result = await processItemReturn({
        db,
        shop,
        sourceCollection: 'sales',
        invoiceId: selectedInvoice.id,
        itemIndex: returnItem.index,
        quantity: returnQuantity,
        cashierName,
      });

      handleCloseReturnModal();
      showNotification(`✅ تم المرتجع رقم ${result.returnNumber} بقيمة ${formatNumber(result.amount)} ج.م`, 'success');
      openPrintPage(buildPrintableReturn(result, cashierName), { newTab: true });
    } catch (error) {
      console.error('Error processing return:', error);
      showNotification(`❌ ${error?.message || 'حدث خطأ أثناء معالجة المرتجع'}`, 'error');
    } finally {
      setIsProcessingReturn(false);
    }
  };

  if (isLoading) {
    return (
      <div className={styles.container}>
        <div className={styles.loading}>
          <p>جاري التحميل...</p>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <div className={styles.titleSection}>
          <HiOutlineReceiptPercent className={styles.titleIcon} />
          <h2 className={styles.title}>الفواتير</h2>
        </div>
        <div className={styles.searchContainer}>
          <HiOutlineSearch className={styles.searchIcon} />
          <input
            type="text"
            placeholder="ابحث برقم الفاتورة أو العميل أو IMEI"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className={styles.searchInput}
          />
        </div>
      </div>

      <div className={styles.invoiceList}>
        {filteredInvoices.length === 0 ? (
          <div className={styles.emptyState}>
            <HiOutlineReceiptPercent className={styles.emptyIcon} />
            <p>لا توجد فواتير</p>
          </div>
        ) : (
          filteredInvoices.map((invoice) => {
            // التأكد من وجود البيانات الأساسية
            const customerName = invoice.customerName || 'غير محدد';
            const invoiceNumber = invoice.invoiceNumber || invoice.id || 'غير محدد';
            
            return (
              <div key={invoice.id} className={styles.invoiceCard}>
                <div className={styles.invoiceInfo}>
                  <h3 className={styles.customerName}>{customerName}</h3>
                  <p className={styles.invoiceNumber}>رقم الفاتورة: {invoiceNumber}</p>
                </div>
                <button
                  className={styles.viewBtn}
                  onClick={() => handleViewInvoice(invoice)}
                  title="عرض التفاصيل"
                >
                  <HiOutlineEye className={styles.viewIcon} />
                  <span>عرض</span>
                </button>
              </div>
            );
          })
        )}
      </div>

      {/* Modal عرض تفاصيل الفاتورة */}
      {selectedInvoice && (
        <div className={styles.modalOverlay} onClick={handleCloseModal}>
          <div className={styles.modalContent} onClick={(e) => e.stopPropagation()}>
            <div className={styles.modalHeader}>
              <h3 className={styles.modalTitle}>تفاصيل الفاتورة</h3>
              <button className={styles.modalCloseBtn} onClick={handleCloseModal}>
                ×
              </button>
            </div>

            <div className={styles.modalBody}>
              {/* معلومات العميل */}
              <div className={styles.modalSection}>
                <h4 className={styles.sectionTitle}>معلومات العميل</h4>
                <div className={styles.infoGrid}>
                  <div className={styles.infoItem}>
                    <span className={styles.infoLabel}>اسم العميل:</span>
                    <span className={styles.infoValue}>{selectedInvoice.customerName || 'غير محدد'}</span>
                  </div>
                  <div className={styles.infoItem}>
                    <span className={styles.infoLabel}>رقم الموبايل:</span>
                    <span className={styles.infoValue}>{selectedInvoice.customerPhone || 'غير محدد'}</span>
                  </div>
                  <div className={styles.infoItem}>
                    <span className={styles.infoLabel}>طريقة الدفع:</span>
                    <span className={styles.infoValue}>
                      {paymentMethodLabel(selectedInvoice.paymentMethod)}
                    </span>
                  </div>
                  {selectedInvoice.paymentMethod === 'wallet' && selectedInvoice.walletNumber && (
                    <div className={styles.infoItem}>
                      <span className={styles.infoLabel}>رقم المحفظة:</span>
                      <span className={styles.infoValue}>{selectedInvoice.walletNumber}</span>
                    </div>
                  )}
                </div>
              </div>

              {/* المنتجات */}
              <div className={styles.modalSection}>
                <h4 className={styles.sectionTitle}>المنتجات</h4>
                <div className={styles.itemsTableContainer}>
                  <div className={styles.itemsTable}>
                    <div className={styles.tableHeader}>
                      <div className={styles.tableCell}>اسم المنتج</div>
                      <div className={styles.tableCell}>الكمية</div>
                      <div className={styles.tableCell}>سعر الوحدة</div>
                      <div className={styles.tableCell}>الخصم</div>
                      <div className={styles.tableCell}>الإجمالي</div>
                      <div className={styles.tableCell}>إجراءات</div>
                    </div>
                    {selectedInvoice.items && Array.isArray(selectedInvoice.items) && selectedInvoice.items.length > 0 ? (
                      selectedInvoice.items.map((item, index) => (
                        <div key={index} className={styles.tableRow}>
                          <div className={styles.tableCell}>
                            {item.productName || 'غير محدد'}
                            {item.serial && item.serial !== '0' ? <div style={{ fontSize: '0.8em', opacity: 0.75 }}>IMEI: {item.serial}</div> : null}
                          </div>
                          <div className={styles.tableCell}>
                            {item.quantity || 0}
                            {(item.returnedQuantity || 0) > 0 ? <div style={{ fontSize: '0.8em', color: 'var(--danger, #dc2626)' }}>مرتجع: {item.returnedQuantity}</div> : null}
                          </div>
                          <div className={styles.tableCell}>{formatNumber(item.unitPrice || 0)} ج.م</div>
                          <div className={styles.tableCell}>{formatNumber((item.itemDiscount || 0) * (item.quantity || 0))} ج.م</div>
                          <div className={styles.tableCell}>{formatNumber(item.totalPrice || 0)} ج.م</div>
                          <div className={styles.tableCell}>
                            <button
                              className={styles.returnBtn}
                              onClick={() => handleReturnItem(item, index)}
                              disabled={returnableQuantity(item) < 1}
                              title={returnableQuantity(item) < 1 ? 'تم إرجاع الكمية بالكامل' : 'مرتجع'}
                            >
                              <HiOutlineArrowUturnLeft className={styles.returnIcon} />
                              <span>مرتجع</span>
                            </button>
                          </div>
                        </div>
                      ))
                    ) : (
                      <div className={styles.emptyItems}>لا توجد منتجات</div>
                    )}
                  </div>
                </div>
              </div>

              {/* الملخص */}
              <div className={styles.modalSection}>
                <h4 className={styles.sectionTitle}>الملخص</h4>
                <div className={styles.summaryGrid}>
                  <div className={styles.summaryItem}>
                    <span className={styles.summaryLabel}>الإجمالي الفرعي:</span>
                    <span className={styles.summaryValue}>{formatNumber(selectedInvoice.subtotal || 0)} ج.م</span>
                  </div>
                  <div className={styles.summaryItem}>
                    <span className={styles.summaryLabel}>الخصم:</span>
                    <span className={styles.summaryValue}>{formatNumber(calculateInvoiceDiscount(selectedInvoice))} ج.م</span>
                  </div>
                  <div className={`${styles.summaryItem} ${styles.totalItem}`}>
                    <span className={styles.summaryLabel}>الإجمالي النهائي:</span>
                    <span className={styles.summaryValue}>{formatNumber(selectedInvoice.total || 0)} ج.م</span>
                  </div>
                  {(selectedInvoice.returnedAmount || 0) > 0 && (
                    <div className={styles.summaryItem}>
                      <span className={styles.summaryLabel}>مرتجعات على الفاتورة:</span>
                      <span className={styles.summaryValue}>-{formatNumber(selectedInvoice.returnedAmount)} ج.م</span>
                    </div>
                  )}
                </div>
              </div>

              {/* التاريخ */}
              <div className={styles.modalSection}>
                <div className={styles.infoItem}>
                  <span className={styles.infoLabel}>التاريخ والوقت:</span>
                  <span className={styles.infoValue}>{formatDate(selectedInvoice.date)}</span>
                </div>
              </div>
            </div>

            <div className={styles.modalActions}>
              <button type="button" className={styles.modalReprintButton} onClick={handleReprintInvoice}>
                <HiOutlinePrinter className={styles.modalReprintIcon} />
                إعادة طباعة
              </button>
              <button type="button" className={styles.modalCloseButton} onClick={handleCloseModal}>
                إغلاق
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal المرتجع */}
      {showReturnModal && returnItem && (
        <div className={styles.returnModalOverlay} onClick={handleCloseReturnModal}>
          <div className={styles.returnModalContent} onClick={(e) => e.stopPropagation()}>
            <div className={styles.returnModalHeader}>
              <h3 className={styles.returnModalTitle}>مرتجع منتج</h3>
              <button className={styles.returnModalCloseBtn} onClick={handleCloseReturnModal}>
                ×
              </button>
            </div>

            <div className={styles.returnModalBody}>
              <div className={styles.returnItemInfo}>
                <div className={styles.returnInfoRow}>
                  <span className={styles.returnInfoLabel}>اسم المنتج:</span>
                  <span className={styles.returnInfoValue}>{returnItem.productName || 'غير محدد'}</span>
                </div>
                <div className={styles.returnInfoRow}>
                  <span className={styles.returnInfoLabel}>الكود:</span>
                  <span className={styles.returnInfoValue}>{returnItem.productCode || '-'}</span>
                </div>
                <div className={styles.returnInfoRow}>
                  <span className={styles.returnInfoLabel}>المتاح للإرجاع:</span>
                  <span className={styles.returnInfoValue}>{returnableQuantity(returnItem)} قطعة</span>
                </div>
                <div className={styles.returnInfoRow}>
                  <span className={styles.returnInfoLabel}>سعر القطعة بعد الخصم:</span>
                  <span className={styles.returnInfoValue}>{formatNumber(itemFinalUnitPrice(returnItem))} ج.م</span>
                </div>
              </div>

              <div className={styles.returnQuantitySection}>
                <label className={styles.returnQuantityLabel}>
                  عدد القطع المراد إرجاعها:
                </label>
                <input
                  type="number"
                  min="1"
                  max={returnableQuantity(returnItem) || 1}
                  value={returnQuantity}
                  onChange={(e) => {
                    const value = parseInt(e.target.value) || 1;
                    const maxQuantity = returnableQuantity(returnItem) || 1;
                    setReturnQuantity(Math.min(Math.max(1, value), maxQuantity));
                  }}
                  className={styles.returnQuantityInput}
                />
                <span className={styles.returnQuantityHint}>
                  (الحد الأقصى: {returnableQuantity(returnItem)} قطعة)
                </span>
              </div>

              <div className={styles.returnWarning}>
                <p>⚠️ سيتم إرجاع القطعة للمخزن وتسجيل إشعار مرتجع على الفاتورة (الفاتورة الأصلية لا تُحذف)</p>
              </div>
            </div>

            <div className={styles.returnModalActions}>
              <button
                className={styles.returnCancelBtn}
                onClick={handleCloseReturnModal}
                disabled={isProcessingReturn}
              >
                إلغاء
              </button>
              <button
                className={styles.returnConfirmBtn}
                onClick={confirmReturn}
                disabled={isProcessingReturn}
              >
                {isProcessingReturn ? 'جاري المعالجة...' : 'تأكيد المرتجع'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Notification Popup */}
      {notification.show && notification.message && (
        <div
          className={`${styles.notification} ${styles[notification.type]}`}
          onClick={hideNotification}
          role="alert"
          aria-live="polite"
        >
          <span className={styles.notificationMessage}>{notification.message}</span>
        </div>
      )}

      {/* Confirm Modal */}
      {showConfirmModal && (
        <div className={styles.confirmModalOverlay} onClick={handleCancelConfirm}>
          <div className={styles.confirmModalContent} onClick={(e) => e.stopPropagation()}>
            <div className={styles.confirmModalHeader}>
              <h3 className={styles.confirmModalTitle}>تأكيد المرتجع</h3>
            </div>
            <div className={styles.confirmModalBody}>
              <p className={styles.confirmModalMessage}>{confirmMessage}</p>
            </div>
            <div className={styles.confirmModalActions}>
              <button
                className={styles.cancelBtn}
                onClick={handleCancelConfirm}
                disabled={isProcessingReturn}
              >
                إلغاء
              </button>
              <button
                className={styles.confirmBtn}
                onClick={handleConfirm}
                disabled={isProcessingReturn}
              >
                {isProcessingReturn ? 'جاري المعالجة...' : 'تأكيد'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}


