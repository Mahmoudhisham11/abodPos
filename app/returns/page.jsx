'use client';
import { useState, useEffect, useRef } from 'react';
import { db } from '@/app/firebase';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { buildPrintableInvoice, openPrintPage, paymentMethodLabel } from '@/lib/printableInvoice';
import { buildPrintableReturn, isPhoneItem, itemFinalUnitPrice, processItemReturn, returnableQuantity } from '@/lib/returns';
import { HiOutlineSearch, HiOutlineEye } from 'react-icons/hi';
import { HiOutlineArrowUturnLeft } from 'react-icons/hi2';
import styles from './styles.module.css';
import Topbar from '@/components/Dashboard/Topbar';
import Sidebar from '@/components/Dashboard/Sidebar';
import ForbiddenAccess from '@/components/ForbiddenAccess';
import useClientRole from '@/hooks/useClientRole';
import useRoutePermission from '@/hooks/useRoutePermission';

export default function Returns() {
  const [invoices, setInvoices] = useState([]);
  const [filteredInvoices, setFilteredInvoices] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedInvoice, setSelectedInvoice] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [returnItem, setReturnItem] = useState(null);
  const [returnQuantity, setReturnQuantity] = useState(1);
  const [returnValue, setReturnValue] = useState(0);
  const [showReturnModal, setShowReturnModal] = useState(false);
  const [isProcessingReturn, setIsProcessingReturn] = useState(false);
  const [notification, setNotification] = useState({ show: false, message: '', type: 'success' });
  const notificationTimerRef = useRef(null);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [confirmMessage, setConfirmMessage] = useState('');
  const [confirmCallback, setConfirmCallback] = useState(null);

  const shop = typeof window !== 'undefined' ? localStorage.getItem('shop') : '';
  const { isRoleReady } = useClientRole();
  const allowed = useRoutePermission('/returns');

  // جلب الفواتير من abodReports collection
  const fetchInvoices = async () => {
    if (!shop) {
      setIsLoading(false);
      return;
    }

    try {
      const q = query(
        collection(db, 'abodReports'),
        where('shop', '==', shop)
      );
      const snapshot = await getDocs(q);
      
      let invoicesList = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      }));

      // ترتيب حسب التاريخ (الأحدث أولاً)
      invoicesList.sort((a, b) => {
        const dateA = a.date?.toDate ? a.date.toDate().getTime() : (a.date?.getTime ? a.date.getTime() : (a.createdAt?.toDate ? a.createdAt.toDate().getTime() : 0));
        const dateB = b.date?.toDate ? b.date.toDate().getTime() : (b.date?.getTime ? b.date.getTime() : (b.createdAt?.toDate ? b.createdAt.toDate().getTime() : 0));
        return dateB - dateA; // ترتيب تنازلي
      });

      setInvoices(invoicesList);
      setFilteredInvoices(invoicesList);
    } catch (error) {
      console.error('Error fetching invoices:', error);
      showNotification('❌ حدث خطأ أثناء جلب الفواتير', 'error');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (shop) {
      fetchInvoices();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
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

  // إخفاء الإشعار تلقائياً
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

  // تنسيق الأرقام
  const formatNumber = (num) => {
    return new Intl.NumberFormat('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    }).format(num);
  };

  // فتح modal عرض التفاصيل
  const handleViewInvoice = (invoice) => {
    setSelectedInvoice(invoice);
  };

  // إغلاق modal
  const handleCloseModal = () => {
    setSelectedInvoice(null);
  };

  // فتح modal المرتجع
  const handleReturnItem = (item, index) => {
    if (returnableQuantity(item) < 1) {
      showNotification('❌ تم إرجاع كل الكمية من هذا الصنف بالفعل', 'error');
      return;
    }
    setReturnItem({ ...item, index });
    setReturnQuantity(1);
    // القيمة الافتراضية = سعر القطعة بعد الخصم (للموبايل ممكن تتعدل لو هيتخصم استهلاك)
    setReturnValue(itemFinalUnitPrice(item));
    setShowReturnModal(true);
  };

  // إغلاق modal المرتجع
  const handleCloseReturnModal = () => {
    setShowReturnModal(false);
    setReturnItem(null);
    setReturnQuantity(1);
    setReturnValue(0);
  };

  const isReturnPhone = returnItem ? isPhoneItem(returnItem) : false;
  const returnMaxRefund = returnItem ? itemFinalUnitPrice(returnItem) * returnQuantity : 0;

  // تأكيد المرتجع
  const confirmReturn = () => {
    if (!returnItem || !selectedInvoice) return;

    const maxQty = returnableQuantity(returnItem);
    if (returnQuantity < 1 || returnQuantity > maxQty) {
      showNotification('❌ الكمية المدخلة غير صحيحة', 'error');
      return;
    }

    if (isReturnPhone && (returnValue <= 0 || returnValue > returnMaxRefund + 0.001)) {
      showNotification(`❌ قيمة المرتجع يجب أن تكون بين 0 و ${formatNumber(returnMaxRefund)} ج.م`, 'error');
      return;
    }

    const amount = isReturnPhone ? returnValue : returnMaxRefund;
    const confirmMsg = `هل أنت متأكد من إرجاع ${returnQuantity} قطعة من "${returnItem.productName}"؟\nسيتم رد ${formatNumber(amount)} ج.م للعميل وإرجاع القطعة للمخزن وطباعة إشعار مرتجع.`;

    showConfirm(confirmMsg, async () => {
      await processReturn();
    });
  };

  // معالجة المرتجع (Transaction واحدة: مخزون + تسجيل على الفاتورة + قيد المرتجع مرة واحدة)
  const processReturn = async () => {
    if (!returnItem || !selectedInvoice) return;

    setIsProcessingReturn(true);
    const cashierName = typeof window !== 'undefined' ? localStorage.getItem('userName') || '' : '';

    try {
      const result = await processItemReturn({
        db,
        shop,
        sourceCollection: 'abodReports',
        invoiceId: selectedInvoice.id,
        itemIndex: returnItem.index,
        quantity: returnQuantity,
        refundAmount: isReturnPhone ? returnValue : undefined,
        cashierName,
      });

      setSelectedInvoice({ ...selectedInvoice, ...result.invoice, id: selectedInvoice.id });
      await fetchInvoices();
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

  if (!isRoleReady) {
    return null;
  }

  if (!allowed) {
    return <ForbiddenAccess />;
  }

  if (isLoading) {
    return (
      <div className={styles.container}>
        <Topbar />
        <div className={styles.content}>
          <Sidebar activeNav="المرتجعات" />
          <main className={styles.main}>
            <div className={styles.loading}>
              <p>جاري التحميل...</p>
            </div>
          </main>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.container}>
      <Topbar />
      <div className={styles.content}>
        <Sidebar activeNav="المرتجعات" />
        <main className={styles.main}>
          <div className={styles.header}>
            <h1 className={styles.pageTitle}>المرتجعات</h1>
          </div>

          {/* حقل البحث */}
          <div className={styles.searchContainer}>
            <HiOutlineSearch className={styles.searchIcon} />
            <input
              type="text"
              placeholder="ابحث برقم الفاتورة أو اسم العميل أو IMEI..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className={styles.searchInput}
            />
          </div>

          {/* جدول الفواتير */}
          {filteredInvoices.length === 0 ? (
            <div className={styles.emptyState}>
              <p>لا توجد فواتير</p>
            </div>
          ) : (
            <div className={styles.tableContainer}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>رقم الفاتورة</th>
                    <th>اسم العميل</th>
                    <th>التاريخ</th>
                    <th>الإجمالي</th>
                    <th>إجراءات</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredInvoices.map((invoice) => (
                    <tr key={invoice.id}>
                      <td>{invoice.invoiceNumber || 'غير محدد'}</td>
                      <td>{invoice.customerName || 'غير محدد'}</td>
                      <td>{formatDate(invoice.date)}</td>
                      <td>{formatNumber(invoice.total || 0)} ج.م</td>
                      <td>
                        <button
                          className={styles.viewBtn}
                          onClick={() => handleViewInvoice(invoice)}
                        >
                          <HiOutlineEye className={styles.viewIcon} />
                          <span>عرض</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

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
                    <h4 className={styles.modalSectionTitle}>معلومات العميل</h4>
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
                      <div className={styles.infoItem}>
                        <span className={styles.infoLabel}>رقم الفاتورة:</span>
                        <span className={styles.infoValue}>{selectedInvoice.invoiceNumber || 'غير محدد'}</span>
                      </div>
                    </div>
                  </div>

                  {/* المنتجات */}
                  <div className={styles.modalSection}>
                    <h4 className={styles.modalSectionTitle}>المنتجات</h4>
                    <div className={styles.itemsTableContainer}>
                      <div className={styles.itemsTable}>
                        <div className={styles.tableHeader}>
                          <div className={styles.tableCell}>اسم المنتج</div>
                          <div className={styles.tableCell}>الكود</div>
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
                              <div className={styles.tableCell}>{item.productCode || '-'}</div>
                              <div className={styles.tableCell}>
                                {item.quantity || 0}
                                {(item.returnedQuantity || 0) > 0 ? <div style={{ fontSize: '0.8em', color: 'var(--danger, #dc2626)' }}>مرتجع: {item.returnedQuantity}</div> : null}
                              </div>
                              <div className={styles.tableCell}>{formatNumber(item.unitPrice || 0)} ج.م</div>
                              <div className={styles.tableCell}>{formatNumber(item.itemDiscount || 0)} ج.م</div>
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
                    <h4 className={styles.modalSectionTitle}>الملخص</h4>
                    <div className={styles.summaryGrid}>
                      <div className={styles.summaryItem}>
                        <span className={styles.summaryLabel}>الإجمالي الفرعي:</span>
                        <span className={styles.summaryValue}>{formatNumber(selectedInvoice.subtotal || 0)} ج.م</span>
                      </div>
                      {selectedInvoice.items && selectedInvoice.items.some(item => (item.itemDiscount || 0) > 0) && (
                        <div className={styles.summaryItem}>
                          <span className={styles.summaryLabel}>إجمالي الخصومات:</span>
                          <span className={styles.summaryValue}>
                            {formatNumber(
                              selectedInvoice.items.reduce((sum, item) => sum + (item.itemDiscount || 0) * (item.quantity || 0), 0)
                            )} ج.م
                          </span>
                        </div>
                      )}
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
                      <div className={styles.summaryItem}>
                        <span className={styles.summaryLabel}>إجمالي الربح:</span>
                        <span className={styles.summaryValue} style={{ color: 'var(--success)' }}>
                          {formatNumber(selectedInvoice.totalProfit || 0)} ج.م
                        </span>
                      </div>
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
                  <button
                    className={styles.modalCloseButton}
                    onClick={() => openPrintPage(buildPrintableInvoice(selectedInvoice), { newTab: true })}
                  >
                    إعادة طباعة
                  </button>
                  <button className={styles.modalCloseButton} onClick={handleCloseModal}>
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
                        const newQuantity = Math.min(Math.max(1, value), maxQuantity);
                        setReturnQuantity(newQuantity);
                        
                        setReturnValue(itemFinalUnitPrice(returnItem) * newQuantity);
                      }}
                      className={styles.returnQuantityInput}
                    />
                    <span className={styles.returnQuantityHint}>
                      (الحد الأقصى: {returnableQuantity(returnItem)} قطعة)
                    </span>
                  </div>

                  {/* حقل قيمة المرتجع للموبايلات فقط */}
                  {isReturnPhone && (
                    <div className={styles.returnValueSection}>
                      <label className={styles.returnValueLabel}>
                        قيمة المرتجع للعميل (ج.م) — أقصى {formatNumber(returnMaxRefund)}:
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={returnValue}
                        onChange={(e) => {
                          const value = parseFloat(e.target.value) || 0;
                          setReturnValue(Math.max(0, value));
                        }}
                        className={styles.returnValueInput}
                      />
                    </div>
                  )}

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
        </main>
      </div>
    </div>
  );
}

