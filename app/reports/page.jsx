'use client';

import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { db } from '@/app/firebase';
import { collection, getDocs, query, where, Timestamp, addDoc, deleteDoc, doc } from 'firebase/firestore';
import {
  HiOutlineChartBar,
  HiOutlinePlus,
  HiOutlineTrash,
  HiOutlineArrowPath,
  HiOutlineCalendarDays,
  HiEllipsisVertical,
  HiOutlineArrowTrendingUp,
  HiOutlineBanknotes,
} from 'react-icons/hi2';
import {
  HiCurrencyDollar,
  HiOutlineMinusCircle,
  HiOutlineTrendingUp,
  HiOutlineCheckCircle,
  HiOutlineXCircle,
} from 'react-icons/hi';
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, PieChart, Pie, Cell } from 'recharts';
import styles from './styles.module.css';
import Topbar from '@/components/Dashboard/Topbar';
import Sidebar from '@/components/Dashboard/Sidebar';
import ForbiddenAccess from '@/components/ForbiddenAccess';
import useClientRole from '@/hooks/useClientRole';
import useRoutePermission from '@/hooks/useRoutePermission';
import {
  loadShopMetrics,
  metricsToDailyTrend,
  extractDocDate,
  shouldIncludeDocByDate,
  parseDateRange,
} from './reportMetrics';
import {
  getCategoryTotalsFromInvoice,
  invoiceMatchesSalesCategoryFilter,
  aggregateSalesByCategory,
  aggregateTopSellingProducts,
} from './salesCategoryHelpers';

const PIE_COLORS = ['#22c55e', '#3b82f6', '#f59e0b'];

function paymentMethodLabel(pm) {
  const p = String(pm || 'cash').toLowerCase();
  if (p === 'wallet') return 'محفظة';
  if (p === 'ajal') return 'آجل';
  return 'كاش';
}

function formatIsoDate(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export default function Reports() {
  const [homeShop, setHomeShop] = useState('');
  const [availableShops, setAvailableShops] = useState([]);
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [rollupMetrics, setRollupMetrics] = useState(null);

  const [ledgerView, setLedgerView] = useState('treasury');
  const [ledgerMenuOpen, setLedgerMenuOpen] = useState(false);
  const ledgerMenuRef = useRef(null);

  const [treasuryTransactions, setTreasuryTransactions] = useState([]);
  const [treasuryExpenses, setTreasuryExpenses] = useState(0);
  const [expenseReportRows, setExpenseReportRows] = useState([]);
  const [salesReportRows, setSalesReportRows] = useState([]);
  /** فلتر أقسام المنتجات لمبيعات التقارير والكارت */
  const [salesProductFilter, setSalesProductFilter] = useState('all');
  const [showTreasuryModal, setShowTreasuryModal] = useState(false);
  const [treasuryModalType, setTreasuryModalType] = useState('deposit');
  const [treasuryAmount, setTreasuryAmount] = useState('');
  const [treasuryDescription, setTreasuryDescription] = useState('');
  const [treasuryDate, setTreasuryDate] = useState('');
  const [isSavingTreasury, setIsSavingTreasury] = useState(false);
  const [showWarning, setShowWarning] = useState(false);
  const [notification, setNotification] = useState({ show: false, message: '', type: 'success' });
  const notificationTimerRef = useRef(null);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [confirmMessage, setConfirmMessage] = useState('');
  const [confirmCallback, setConfirmCallback] = useState(null);

  const { isRoleReady } = useClientRole();
  const allowed = useRoutePermission('/reports');

  const formatNumber = (num) =>
    new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(num);

  useEffect(() => {
    setHomeShop(localStorage.getItem('shop') || '');
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const snapshot = await getDocs(collection(db, 'abodUsers'));
        const shopSet = new Set();
        snapshot.forEach((docSnap) => {
          const s = docSnap.data()?.shop;
          if (s != null && String(s).trim()) shopSet.add(String(s).trim());
        });
        const stored = (localStorage.getItem('shop') || '').trim();
        if (stored) shopSet.add(stored);
        setAvailableShops(Array.from(shopSet).sort((a, b) => a.localeCompare(b, 'ar')));
      } catch (e) {
        console.error('loadAvailableShops', e);
      }
    })();
  }, []);

  const loadDashboardMetrics = useCallback(async () => {
    if (!homeShop) {
      setIsLoading(false);
      setRollupMetrics(null);
      return;
    }
    setIsLoading(true);
    try {
      const m = await loadShopMetrics(db, homeShop, fromDate, toDate);
      setRollupMetrics(m);
    } catch (e) {
      console.error('loadDashboardMetrics', e);
    } finally {
      setIsLoading(false);
    }
  }, [homeShop, fromDate, toDate]);

  const fetchTreasuryTransactions = useCallback(async () => {
    if (!homeShop) {
      setTreasuryTransactions([]);
      setTreasuryExpenses(0);
      return;
    }
    try {
      const { fromDateObj, toDateObj } = parseDateRange(fromDate, toDate);
      const q = query(collection(db, 'treasury'), where('shop', '==', homeShop));
      const snapshot = await getDocs(q);

      const transactions = [];
      let totalWithdrawals = 0;

      snapshot.forEach((docSnap) => {
        const data = docSnap.data();
        if (!shouldIncludeDocByDate(data, fromDateObj, toDateObj)) return;
        transactions.push({ id: docSnap.id, ...data });
        if (data.type === 'withdrawal') totalWithdrawals += data.amount || 0;
      });

      transactions.sort((a, b) => {
        const dateA = extractDocDate(a)?.getTime() ?? 0;
        const dateB = extractDocDate(b)?.getTime() ?? 0;
        return dateB - dateA;
      });

      setTreasuryTransactions(transactions);
      setTreasuryExpenses(totalWithdrawals);
    } catch (e) {
      console.error('fetchTreasuryTransactions', e);
    }
  }, [homeShop, fromDate, toDate]);

  const fetchExpenseReports = useCallback(async () => {
    if (!homeShop) {
      setExpenseReportRows([]);
      return;
    }
    try {
      const { fromDateObj, toDateObj } = parseDateRange(fromDate, toDate);
      const q = query(collection(db, 'expensesReports'), where('shop', '==', homeShop));
      const snapshot = await getDocs(q);
      const rows = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data();
        if (!shouldIncludeDocByDate(data, fromDateObj, toDateObj)) return;
        rows.push({ id: docSnap.id, ...data });
      });
      rows.sort((a, b) => (extractDocDate(b)?.getTime() ?? 0) - (extractDocDate(a)?.getTime() ?? 0));
      setExpenseReportRows(rows);
    } catch (e) {
      console.error('fetchExpenseReports', e);
    }
  }, [homeShop, fromDate, toDate]);

  const fetchSalesReports = useCallback(async () => {
    if (!homeShop) {
      setSalesReportRows([]);
      return;
    }
    try {
      const { fromDateObj, toDateObj } = parseDateRange(fromDate, toDate);
      const q = query(collection(db, 'abodReports'), where('shop', '==', homeShop));
      const snapshot = await getDocs(q);
      const rows = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data();
        if (!shouldIncludeDocByDate(data, fromDateObj, toDateObj)) return;
        rows.push({ id: docSnap.id, ...data });
      });
      rows.sort((a, b) => (extractDocDate(b)?.getTime() ?? 0) - (extractDocDate(a)?.getTime() ?? 0));
      setSalesReportRows(rows);
    } catch (e) {
      console.error('fetchSalesReports', e);
    }
  }, [homeShop, fromDate, toDate]);

  const categorySalesSummary = useMemo(
    () => aggregateSalesByCategory(salesReportRows, salesProductFilter),
    [salesReportRows, salesProductFilter]
  );

  const displayedSalesRows = useMemo(
    () =>
      salesReportRows.filter((row) =>
        invoiceMatchesSalesCategoryFilter(row, salesProductFilter)
      ),
    [salesReportRows, salesProductFilter]
  );

  const displayTotalSales =
    salesProductFilter === 'all'
      ? rollupMetrics?.totalSales ?? 0
      : categorySalesSummary.totalSales;

  const displaySalesInvoiceCount =
    salesProductFilter === 'all'
      ? rollupMetrics?.invoiceCount ?? 0
      : categorySalesSummary.invoiceCount;

  const topSellingProducts = useMemo(
    () => aggregateTopSellingProducts(salesReportRows, salesProductFilter, 4),
    [salesReportRows, salesProductFilter]
  );

  useEffect(() => {
    loadDashboardMetrics();
  }, [loadDashboardMetrics]);

  useEffect(() => {
    fetchTreasuryTransactions();
  }, [fetchTreasuryTransactions]);

  useEffect(() => {
    if (!homeShop) return;
    fetchSalesReports();
  }, [homeShop, fromDate, toDate, fetchSalesReports]);

  useEffect(() => {
    if (!homeShop) return;
    if (ledgerView === 'expensesReports') fetchExpenseReports();
  }, [ledgerView, homeShop, fromDate, toDate, fetchExpenseReports]);

  useEffect(() => {
    function handleDocMouseDown(e) {
      if (!ledgerMenuOpen) return;
      if (ledgerMenuRef.current && !ledgerMenuRef.current.contains(e.target)) {
        setLedgerMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleDocMouseDown);
    return () => document.removeEventListener('mousedown', handleDocMouseDown);
  }, [ledgerMenuOpen]);

  useEffect(() => {
    if (!treasuryDate && showTreasuryModal) {
      setTreasuryDate(formatIsoDate(new Date()));
    }
  }, [showTreasuryModal, treasuryDate]);

  useEffect(() => {
    if (notification.show) {
      if (notificationTimerRef.current) clearTimeout(notificationTimerRef.current);
      notificationTimerRef.current = setTimeout(() => {
        setNotification({ show: false, message: '', type: 'success' });
        notificationTimerRef.current = null;
      }, 3000);
      return () => {
        if (notificationTimerRef.current) {
          clearTimeout(notificationTimerRef.current);
          notificationTimerRef.current = null;
        }
      };
    }
  }, [notification.show]);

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

  const showConfirm = (message, callback) => {
    setConfirmMessage(message);
    setConfirmCallback(() => callback);
    setShowConfirmModal(true);
  };

  const handleConfirm = () => {
    if (confirmCallback) confirmCallback();
    setShowConfirmModal(false);
    setConfirmMessage('');
    setConfirmCallback(null);
  };

  const handleCancelConfirm = () => {
    setShowConfirmModal(false);
    setConfirmMessage('');
    setConfirmCallback(null);
  };

  const presetToday = () => {
    const t = new Date();
    const iso = formatIsoDate(t);
    setFromDate(iso);
    setToDate(iso);
  };

  const presetLast7 = () => {
    const to = new Date();
    const from = new Date(to);
    from.setDate(from.getDate() - 6);
    setFromDate(formatIsoDate(from));
    setToDate(formatIsoDate(to));
  };

  const presetThisMonth = () => {
    const to = new Date();
    const from = new Date(to.getFullYear(), to.getMonth(), 1);
    setFromDate(formatIsoDate(from));
    setToDate(formatIsoDate(to));
  };

  const clearDates = () => {
    setFromDate('');
    setToDate('');
  };

  const handleOpenTreasuryModal = (type) => {
    setTreasuryModalType(type);
    setTreasuryAmount('');
    setTreasuryDescription('');
    setShowWarning(false);
    setTreasuryDate(formatIsoDate(new Date()));
    setShowTreasuryModal(true);
  };

  const handleCloseTreasuryModal = () => {
    setShowTreasuryModal(false);
    setTreasuryAmount('');
    setTreasuryDescription('');
    setTreasuryDate('');
    setShowWarning(false);
  };

  const netProfit = rollupMetrics?.netProfit ?? 0;
  const displayTreasury = rollupMetrics?.displayTreasury ?? 0;

  const handleAddDeposit = async (e) => {
    e.preventDefault();
    if (!homeShop) {
      showNotification('يجب تسجيل الدخول أو تحديد الفرع', 'error');
      return;
    }
    if (!treasuryAmount || !treasuryDate) {
      showNotification('يرجى ملء جميع الحقول المطلوبة', 'error');
      return;
    }
    setIsSavingTreasury(true);
    try {
      await addDoc(collection(db, 'treasury'), {
        shop: homeShop,
        type: 'deposit',
        amount: parseFloat(treasuryAmount),
        description: treasuryDescription.trim() || 'إضافة مبلغ للخزنة',
        date: Timestamp.fromDate(new Date(treasuryDate)),
        createdAt: new Date(),
      });
      showNotification('✅ تم إضافة المبلغ بنجاح', 'success');
      handleCloseTreasuryModal();
      fetchTreasuryTransactions();
      loadDashboardMetrics();
    } catch (error) {
      console.error(error);
      showNotification('❌ حدث خطأ أثناء إضافة المبلغ', 'error');
    } finally {
      setIsSavingTreasury(false);
    }
  };

  const handleWithdraw = async (e) => {
    e.preventDefault();
    if (!homeShop) {
      showNotification('يجب تسجيل الدخول أو تحديد الفرع', 'error');
      return;
    }
    if (!treasuryAmount || !treasuryDate) {
      showNotification('يرجى ملء جميع الحقول المطلوبة', 'error');
      return;
    }
    const amount = parseFloat(treasuryAmount);
    if (amount > displayTreasury) {
      showNotification('❌ لا يمكن صرف مبلغ أكبر من الموجود في الخزنة', 'error');
      return;
    }
    if (amount > netProfit && !showWarning) {
      setShowWarning(true);
      return;
    }
    setIsSavingTreasury(true);
    try {
      await addDoc(collection(db, 'treasury'), {
        shop: homeShop,
        type: 'withdrawal',
        amount,
        description: treasuryDescription.trim() || 'صرف من الخزنة',
        date: Timestamp.fromDate(new Date(treasuryDate)),
        createdAt: new Date(),
      });
      showNotification('✅ تم الصرف بنجاح', 'success');
      handleCloseTreasuryModal();
      fetchTreasuryTransactions();
      loadDashboardMetrics();
    } catch (error) {
      console.error(error);
      showNotification('❌ حدث خطأ أثناء الصرف', 'error');
    } finally {
      setIsSavingTreasury(false);
    }
  };

  const handleDeleteTransaction = (transactionId) => {
    const transaction = treasuryTransactions.find((t) => t.id === transactionId);
    const message = `هل أنت متأكد من حذف هذه المعاملة؟\n${transaction ? `المبلغ: ${formatNumber(transaction.amount || 0)} ج.م` : ''}`;
    showConfirm(message, async () => {
      try {
        await deleteDoc(doc(db, 'treasury', transactionId));
        showNotification('✅ تم حذف المعاملة بنجاح', 'success');
        fetchTreasuryTransactions();
        loadDashboardMetrics();
      } catch (error) {
        console.error(error);
        showNotification('❌ حدث خطأ أثناء حذف المعاملة', 'error');
      }
    });
  };

  const handleDeleteSalesInvoice = (row) => {
    const inv = row.invoiceNumber != null ? String(row.invoiceNumber) : row.id;
    const message = `هل أنت متأكد من حذف فاتورة رقم ${inv}؟\nالإجمالي: ${formatNumber(row.total || 0)} ج.م`;
    showConfirm(message, async () => {
      try {
        await deleteDoc(doc(db, 'abodReports', row.id));
        showNotification('✅ تم حذف الفاتورة بنجاح', 'success');
        fetchSalesReports();
        loadDashboardMetrics();
      } catch (error) {
        console.error(error);
        showNotification('❌ حدث خطأ أثناء حذف الفاتورة', 'error');
      }
    });
  };

  const handleDeleteExpenseReport = (row) => {
    const message = `هل أنت متأكد من حذف هذا المصروف من التقارير؟\n${row.description ? `"${row.description}"\n` : ''}المبلغ: ${formatNumber(row.amount || 0)} ج.م`;
    showConfirm(message, async () => {
      try {
        await deleteDoc(doc(db, 'expensesReports', row.id));
        showNotification('✅ تم حذف المصروف بنجاح', 'success');
        fetchExpenseReports();
        loadDashboardMetrics();
      } catch (error) {
        console.error(error);
        showNotification('❌ حدث خطأ أثناء حذف المصروف', 'error');
      }
    });
  };

  const refreshLedgerRowsForView = useCallback(() => {
    if (ledgerView === 'treasury') fetchTreasuryTransactions();
    else if (ledgerView === 'expensesReports') fetchExpenseReports();
    else fetchSalesReports();
  }, [ledgerView, fetchTreasuryTransactions, fetchExpenseReports, fetchSalesReports]);

  const formatDate = (date) => {
    if (!date) return 'غير محدد';
    try {
      let dateObj;
      if (date.toDate) dateObj = date.toDate();
      else if (date instanceof Date) dateObj = date;
      else return 'غير محدد';
      const day = dateObj.getDate().toString().padStart(2, '0');
      const month = (dateObj.getMonth() + 1).toString().padStart(2, '0');
      const year = dateObj.getFullYear();
      return `${day}/${month}/${year}`;
    } catch {
      return 'غير محدد';
    }
  };

  const dailyTrend = rollupMetrics ? metricsToDailyTrend(rollupMetrics) : [];
  const paymentPieData = rollupMetrics
    ? [
        { name: 'كاش', value: rollupMetrics.paymentCash },
        { name: 'محفظة', value: rollupMetrics.paymentWallet },
        { name: 'أجل', value: rollupMetrics.paymentOther },
      ].filter((x) => x.value > 0)
    : [];

  const chartTooltipFormatter = (value) => [`${formatNumber(Number(value))} ج.م`, ''];

  const ledgerSectionTitle =
    ledgerView === 'treasury'
      ? `معاملات الخزنة — ${homeShop}`
      : ledgerView === 'expensesReports'
        ? `مصاريف التقارير — ${homeShop}`
        : `مبيعات التقارير — ${homeShop}`;

  if (!isRoleReady) return null;
  if (!allowed) return <ForbiddenAccess />;

  return (
    <div className={styles.container}>
      <Topbar />
      <div className={styles.content}>
        <Sidebar />
        <main className={styles.main}>
          <div className={styles.dashboardHeader}>
            <div>
              <h1 className={styles.pageTitle}>التقارير والتحليلات</h1>
              <p className={styles.dashboardSubtitle}>يمكنك اختيار أي فرع لعرض تقاريره مؤقتًا دون التأثير على فرعك الأساسي.</p>
            </div>
            <button
              type="button"
              className={styles.refreshBtn}
              onClick={() => {
                loadDashboardMetrics();
                fetchTreasuryTransactions();
                fetchSalesReports();
                refreshLedgerRowsForView();
              }}
              disabled={isLoading}
            >
              <HiOutlineArrowPath className={isLoading ? styles.spinning : ''} />
              تحديث
            </button>
          </div>

          <section className={styles.toolbar}>
            <div className={styles.presets}>
              <span className={styles.toolbarLabel}>الفرع:</span>
              <select
                className={styles.toolbarInput}
                value={homeShop}
                onChange={(e) => setHomeShop(e.target.value)}
              >
                {homeShop && !availableShops.includes(homeShop) && (
                  <option value={homeShop}>{homeShop}</option>
                )}
                {availableShops.map((shop) => (
                  <option key={shop} value={shop}>
                    {shop}
                  </option>
                ))}
              </select>
            </div>
            <div className={styles.presets}>
              <span className={styles.toolbarLabel}>فترة سريعة:</span>
              <button type="button" className={styles.presetBtn} onClick={presetToday}>
                اليوم
              </button>
              <button type="button" className={styles.presetBtn} onClick={presetLast7}>
                آخر 7 أيام
              </button>
              <button type="button" className={styles.presetBtn} onClick={presetThisMonth}>
                هذا الشهر
              </button>
            </div>
            <div className={styles.toolbarDates}>
              <label className={styles.toolbarField}>
                <HiOutlineCalendarDays className={styles.toolbarIcon} />
                من
                <input type="date" className={styles.toolbarInput} value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
              </label>
              <label className={styles.toolbarField}>
                <HiOutlineCalendarDays className={styles.toolbarIcon} />
                إلى
                <input type="date" className={styles.toolbarInput} value={toDate} onChange={(e) => setToDate(e.target.value)} />
              </label>
              {(fromDate || toDate) && (
                <button type="button" className={styles.clearFilterBtn} onClick={clearDates}>
                  مسح التواريخ
                </button>
              )}
            </div>
          </section>

          {isLoading ? (
            <div className={styles.skeletonGrid}>
              {[1, 2, 3, 4, 5, 6, 7].map((k) => (
                <div key={k} className={styles.skeletonCard} />
              ))}
            </div>
          ) : (
            <div className={styles.statsGrid}>
              <div className={`${styles.statCard} ${styles.accentSales}`}>
                <div className={styles.cardHeader}>
                  <div className={styles.cardIconContainer}>
                    <HiOutlineChartBar className={styles.cardIcon} />
                  </div>
                </div>
                <div className={styles.cardContent}>
                  <h3 className={styles.cardTitle}>إجمالي المبيعات</h3>
                  {salesProductFilter !== 'all' && (
                    <p className={styles.cardFilterHint}>
                      {salesProductFilter === 'phone' ? 'حسب أصناف الموبايل فقط' : 'حسب الأكسسوارات فقط'}
                    </p>
                  )}
                  <p className={styles.cardValue}>{formatNumber(displayTotalSales)} ج.م</p>
                  <div className={styles.cardTrend}>
                    <span className={styles.trendLabel}>فواتير: {displaySalesInvoiceCount}</span>
                  </div>
                </div>
              </div>

              <div className={`${styles.statCard} ${styles.primaryCard}`}>
                <div className={styles.cardHeader}>
                  <div className={styles.cardIconContainer}>
                    <HiCurrencyDollar className={styles.cardIcon} />
                  </div>
                </div>
                <div className={styles.cardContent}>
                  <h3 className={styles.cardTitle}>الخزنة</h3>
                  <p className={styles.cardValue}>{formatNumber(rollupMetrics?.displayTreasury ?? 0)} ج.م</p>
                  <div className={styles.cardTrend}>
                    <span className={styles.trendLabel}>صافي المبيع + إيداعات − سحوبات</span>
                  </div>
                </div>
              </div>

              <div className={styles.statCard}>
                <div className={styles.cardHeader}>
                  <div className={styles.cardIconContainer}>
                    <HiOutlineBanknotes className={styles.cardIcon} />
                  </div>
                </div>
                <div className={styles.cardContent}>
                  <h3 className={styles.cardTitle}>أرباح الكاش</h3>
                  <p className={styles.cardValue}>{formatNumber(rollupMetrics?.reportsCommationTotal ?? 0)} ج.م</p>
                  <div className={styles.cardTrend}>
                    <span className={styles.trendLabel}>مجموع العمولة من كل سجلات الكاش لهذا الفرع</span>
                  </div>
                </div>
              </div>

              <div className={styles.statCard}>
                <div className={styles.cardHeader}>
                  <div className={styles.cardIconContainer}>
                    <HiOutlineMinusCircle className={styles.cardIcon} />
                  </div>
                </div>
                <div className={styles.cardContent}>
                  <h3 className={styles.cardTitle}>المصاريف</h3>
                  <p className={styles.cardValue}>{formatNumber(rollupMetrics?.totalExpenses ?? 0)} ج.م</p>
                  <div className={styles.cardTrend}>
                    <span className={styles.trendLabel}>سجلات: {rollupMetrics?.expenseCount ?? 0}</span>
                  </div>
                </div>
              </div>

              <div className={styles.statCard}>
                <div className={styles.cardHeader}>
                  <div className={styles.cardIconContainer}>
                    <HiOutlineTrendingUp className={styles.cardIcon} />
                  </div>
                </div>
                <div className={styles.cardContent}>
                  <h3 className={styles.cardTitle}>صافي الربح</h3>
                  <p className={`${styles.cardValue} ${netProfit < 0 ? styles.negativeValue : styles.positiveValue}`}>
                    {formatNumber(netProfit)} ج.م
                  </p>
                  <div className={styles.cardTrend}>
                    <span className={styles.trendLabel}>أرباح المبيعات − المصاريف</span>
                  </div>
                </div>
              </div>

              <div className={`${styles.statCard} ${rollupMetrics?.profitStatus === 'profit' ? styles.profitCard : styles.lossCard}`}>
                <div className={styles.cardHeader}>
                  <div className={styles.cardIconContainer}>
                    {rollupMetrics?.profitStatus === 'profit' ? (
                      <HiOutlineCheckCircle className={styles.cardIcon} />
                    ) : (
                      <HiOutlineXCircle className={styles.cardIcon} />
                    )}
                  </div>
                </div>
                <div className={styles.cardContent}>
                  <h3 className={styles.cardTitle}>الحالة</h3>
                  <p className={styles.cardValue}>{rollupMetrics?.profitStatus === 'profit' ? 'ربح' : 'خسارة'}</p>
                  <div className={styles.cardTrend}>
                    <span className={styles.trendLabel}>
                      {rollupMetrics?.profitStatus === 'profit'
                        ? 'الأرباح التشغيلية أكبر من المصاريف'
                        : 'المصاريف أكبر من أرباح المبيعات'}
                    </span>
                  </div>
                </div>
              </div>

              <div className={styles.statCard}>
                <div className={styles.cardHeader}>
                  <div className={styles.cardIconContainer}>
                    <HiOutlineMinusCircle className={styles.cardIcon} />
                  </div>
                </div>
                <div className={styles.cardContent}>
                  <h3 className={styles.cardTitle}>مصاريف الخزنة</h3>
                  <p className={styles.cardValue}>{formatNumber(homeShop ? treasuryExpenses : 0)} ج.م</p>
                  <div className={styles.cardTrend}>
                    <span className={styles.trendLabel}>إجمالي الصرف من الخزنة في الفترة</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {!isLoading && rollupMetrics && (
            <section className={styles.chartsSection}>
              <div className={styles.chartCard}>
                <h3 className={styles.chartTitle}>المبيعات والأرباح والمصاريف يومياً</h3>
                <div className={styles.chartInner} dir="ltr">
                  {dailyTrend.length === 0 ? (
                    <p className={styles.chartEmpty}>لا توجد بيانات في هذه الفترة</p>
                  ) : (
                    <ResponsiveContainer width="100%" height={320}>
                      <LineChart data={dailyTrend} margin={{ top: 8, right: 16, left: 8, bottom: 8 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                        <XAxis dataKey="label" tick={{ fill: 'var(--text-secondary)', fontSize: 11 }} />
                        <YAxis tick={{ fill: 'var(--text-secondary)', fontSize: 11 }} tickFormatter={(v) => formatNumber(v)} />
                        <Tooltip formatter={chartTooltipFormatter} contentStyle={{ background: 'var(--card)', border: '1px solid var(--border)' }} />
                        <Legend />
                        <Line type="monotone" dataKey="sales" name="مبيعات" stroke="#3b82f6" strokeWidth={2} dot={false} />
                        <Line type="monotone" dataKey="profit" name="ربح" stroke="#22c55e" strokeWidth={2} dot={false} />
                        <Line type="monotone" dataKey="expenses" name="مصاريف" stroke="#ef4444" strokeWidth={2} dot={false} />
                      </LineChart>
                    </ResponsiveContainer>
                  )}
                </div>
              </div>

              <div className={styles.chartsRowTwo}>
                <div className={styles.chartCard}>
                  <h3 className={styles.chartTitle}>توزيع طرق الدفع (حسب إجمالي الفاتورة)</h3>
                  <div className={styles.chartInner} dir="ltr">
                    {paymentPieData.length === 0 ? (
                      <p className={styles.chartEmpty}>لا توجد بيانات للعرض</p>
                    ) : (
                      <ResponsiveContainer width="100%" height={280}>
                        <PieChart>
                          <Pie data={paymentPieData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={90} label>
                            {paymentPieData.map((entry, i) => (
                              <Cell key={entry.name} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                            ))}
                          </Pie>
                          <Tooltip formatter={chartTooltipFormatter} />
                        </PieChart>
                      </ResponsiveContainer>
                    )}
                  </div>
                </div>

                {homeShop && (
                  <section className={styles.topProductsSection}>
                    <div className={styles.topProductsHeader}>
                      <div className={styles.topProductsTitleRow}>
                        <span className={styles.topProductsIconWrap}>
                          <HiOutlineArrowTrendingUp className={styles.topProductsIcon} aria-hidden />
                        </span>
                        <div>
                          <h3 className={styles.topProductsTitle}>أكثر المنتجات مبيعًا</h3>
                          <p className={styles.topProductsHint}>
                            حسب فواتير التقارير (بعد تقفيل الوردية) والفترة الزمنية أعلاه.
                            {salesProductFilter === 'phone' ? ' — أصناف الموبايل فقط.' : ''}
                            {salesProductFilter === 'accessory' ? ' — الأكسسوارات فقط.' : ''}
                          </p>
                        </div>
                      </div>
                    </div>
                    <div className={styles.topProductsTableWrap}>
                      {topSellingProducts.length === 0 ? (
                        <p className={styles.chartEmpty}>لا توجد بيانات أصناف في هذه الفترة</p>
                      ) : (
                        <table className={styles.topProductsTable}>
                          <thead>
                            <tr>
                              <th>#</th>
                              <th>الكود</th>
                              <th>اسم المنتج</th>
                              <th>النوع</th>
                              <th>القطع المباعة</th>
                              <th>إجمالي المبيعات</th>
                              <th>ربح الأصناف</th>
                            </tr>
                          </thead>
                          <tbody>
                            {topSellingProducts.map((p, index) => (
                              <tr key={`${p.productCode ?? ''}-${p.productName}-${index}`}>
                                <td className={styles.topProductsRank}>{index + 1}</td>
                                <td>{p.productCode != null ? p.productCode : '—'}</td>
                                <td className={styles.topProductsNameCell}>{p.productName}</td>
                                <td>
                                  <span
                                    className={`${styles.topProductsTypeBadge} ${p.type === 'phone' ? styles.topProductsTypePhone : styles.topProductsTypeAccessory}`}
                                  >
                                    {p.type === 'phone' ? 'موبايل' : 'أكسسوار'}
                                  </span>
                                </td>
                                <td className={styles.topProductsNumberCell}>
                                  {(() => {
                                    const q = Number(p.quantitySold) || 0;
                                    return Number.isInteger(q)
                                      ? q.toLocaleString('en-US')
                                      : formatNumber(q);
                                  })()}
                                </td>
                                <td className={styles.priceCell}>{formatNumber(p.revenue)} ج.م</td>
                                <td className={styles.priceCell}>{formatNumber(p.profit)} ج.م</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      )}
                    </div>
                  </section>
                )}
              </div>
            </section>
          )}

          {homeShop && (
            <div className={styles.treasurySection}>
              <div className={styles.treasuryHeader}>
                <div className={styles.ledgerHeaderTop}>
                  <h2 className={`${styles.treasuryTitle} ${styles.ledgerTitleGrow}`}>{ledgerSectionTitle}</h2>
                  <div className={styles.ledgerToolbarEnd}>
                    {ledgerView === 'treasury' && (
                      <>
                        <button type="button" className={`${styles.treasuryBtn} ${styles.depositBtn}`} onClick={() => handleOpenTreasuryModal('deposit')}>
                          <HiOutlinePlus className={styles.btnIcon} />
                          إضافة مبلغ
                        </button>
                        <button
                          type="button"
                          className={`${styles.treasuryBtn} ${styles.withdrawBtn}`}
                          onClick={() => handleOpenTreasuryModal('withdrawal')}
                        >
                          <HiOutlineMinusCircle className={styles.btnIcon} />
                          صرف من الخزنة
                        </button>
                      </>
                    )}
                    <div className={styles.kebabWrap} ref={ledgerMenuRef}>
                      <button
                        type="button"
                        className={styles.kebabBtn}
                        aria-expanded={ledgerMenuOpen}
                        aria-haspopup="menu"
                        aria-label="اختيار نوع الجدول"
                        onClick={() => setLedgerMenuOpen((o) => !o)}
                      >
                        <HiEllipsisVertical />
                      </button>
                      {ledgerMenuOpen && (
                        <ul className={styles.ledgerDropdown} role="menu">
                          <li>
                            <button
                              type="button"
                              role="menuitem"
                              className={ledgerView === 'treasury' ? styles.ledgerDropdownItemActive : styles.ledgerDropdownItem}
                              onClick={() => {
                                setLedgerView('treasury');
                                setLedgerMenuOpen(false);
                              }}
                            >
                              معاملات الخزنة
                            </button>
                          </li>
                          <li>
                            <button
                              type="button"
                              role="menuitem"
                              className={ledgerView === 'expensesReports' ? styles.ledgerDropdownItemActive : styles.ledgerDropdownItem}
                              onClick={() => {
                                setLedgerView('expensesReports');
                                setLedgerMenuOpen(false);
                              }}
                            >
                              مصاريف التقارير
                            </button>
                          </li>
                          <li>
                            <button
                              type="button"
                              role="menuitem"
                              className={ledgerView === 'abodReports' ? styles.ledgerDropdownItemActive : styles.ledgerDropdownItem}
                              onClick={() => {
                                setLedgerView('abodReports');
                                setLedgerMenuOpen(false);
                              }}
                            >
                              مبيعات التقارير
                            </button>
                          </li>
                        </ul>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              <div className={styles.tableContainer}>
                {ledgerView === 'treasury' && (
                  <table className={styles.dataTable}>
                    <thead>
                      <tr>
                        <th>النوع</th>
                        <th>المبلغ</th>
                        <th>الوصف</th>
                        <th>التاريخ</th>
                        <th>الإجراءات</th>
                      </tr>
                    </thead>
                    <tbody>
                      {treasuryTransactions.length === 0 ? (
                        <tr>
                          <td colSpan={5} className={styles.emptyRow}>
                            لا توجد معاملات
                          </td>
                        </tr>
                      ) : (
                        treasuryTransactions.map((transaction) => (
                          <tr key={transaction.id}>
                            <td>
                              <span
                                className={`${styles.typeBadge} ${transaction.type === 'deposit' ? styles.depositBadge : styles.withdrawBadge}`}
                              >
                                {transaction.type === 'deposit' ? 'إضافة' : 'صرف'}
                              </span>
                            </td>
                            <td className={styles.priceCell}>{formatNumber(transaction.amount || 0)} ج.م</td>
                            <td>{transaction.description || '-'}</td>
                            <td>{formatDate(transaction.date || transaction.createdAt)}</td>
                            <td>
                              <button
                                type="button"
                                className={styles.deleteBtn}
                                onClick={() => handleDeleteTransaction(transaction.id)}
                                title="حذف"
                              >
                                <HiOutlineTrash className={styles.deleteIcon} />
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                )}

                {ledgerView === 'expensesReports' && (
                  <table className={styles.dataTable}>
                    <thead>
                      <tr>
                        <th>القسم</th>
                        <th>المبلغ</th>
                        <th>الوصف</th>
                        <th>التاريخ</th>
                        <th>الإجراءات</th>
                      </tr>
                    </thead>
                    <tbody>
                      {expenseReportRows.length === 0 ? (
                        <tr>
                          <td colSpan={5} className={styles.emptyRow}>
                            لا توجد مصاريف في هذه الفترة
                          </td>
                        </tr>
                      ) : (
                        expenseReportRows.map((row) => (
                          <tr key={row.id}>
                            <td>{row.categoryName || '-'}</td>
                            <td className={styles.priceCell}>{formatNumber(row.amount || 0)} ج.م</td>
                            <td>{row.description || '-'}</td>
                            <td>{formatDate(row.date || row.createdAt)}</td>
                            <td>
                              <button
                                type="button"
                                className={styles.deleteBtn}
                                onClick={() => handleDeleteExpenseReport(row)}
                                title="حذف"
                              >
                                <HiOutlineTrash className={styles.deleteIcon} />
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                )}

                {ledgerView === 'abodReports' && (
                  <>
                    <div className={styles.salesCategoryFilterRow}>
                      <span className={styles.salesCategoryLabel}>قسم المنتج:</span>
                      <div className={styles.salesCategoryToggle} role="group" aria-label="تصفية مبيعات التقارير حسب قسم المنتج">
                        <button
                          type="button"
                          className={`${styles.salesCategoryToggleBtn} ${salesProductFilter === 'all' ? styles.salesCategoryToggleBtnActive : ''}`}
                          onClick={() => setSalesProductFilter('all')}
                        >
                          الكل
                        </button>
                        <button
                          type="button"
                          className={`${styles.salesCategoryToggleBtn} ${salesProductFilter === 'phone' ? styles.salesCategoryToggleBtnActive : ''}`}
                          onClick={() => setSalesProductFilter('phone')}
                        >
                          موبايلات
                        </button>
                        <button
                          type="button"
                          className={`${styles.salesCategoryToggleBtn} ${salesProductFilter === 'accessory' ? styles.salesCategoryToggleBtnActive : ''}`}
                          onClick={() => setSalesProductFilter('accessory')}
                        >
                          أكسسوارات
                        </button>
                      </div>
                    </div>
                    <table className={styles.dataTable}>
                      <thead>
                        <tr>
                          <th>رقم الفاتورة</th>
                          <th>الإجمالي</th>
                          <th>صافي الربح</th>
                          <th>طريقة الدفع</th>
                          <th>التاريخ</th>
                          <th>الإجراءات</th>
                        </tr>
                      </thead>
                      <tbody>
                        {salesReportRows.length === 0 ? (
                          <tr>
                            <td colSpan={6} className={styles.emptyRow}>
                              لا توجد فواتير في هذه الفترة
                            </td>
                          </tr>
                        ) : displayedSalesRows.length === 0 ? (
                          <tr>
                            <td colSpan={6} className={styles.emptyRow}>
                              لا توجد مبيعات لهذا القسم في هذه الفترة
                            </td>
                          </tr>
                        ) : (
                          displayedSalesRows.map((row) => {
                            const { total: rowTotal, profit: rowProfit } = getCategoryTotalsFromInvoice(
                              row,
                              salesProductFilter
                            );
                            return (
                              <tr key={row.id}>
                                <td>{row.invoiceNumber != null ? row.invoiceNumber : '-'}</td>
                                <td className={styles.priceCell}>{formatNumber(rowTotal)} ج.م</td>
                                <td className={styles.priceCell}>{formatNumber(rowProfit)} ج.م</td>
                                <td>{paymentMethodLabel(row.paymentMethod)}</td>
                                <td>{formatDate(row.date || row.createdAt)}</td>
                                <td>
                                  <button
                                    type="button"
                                    className={styles.deleteBtn}
                                    onClick={() => handleDeleteSalesInvoice(row)}
                                    title="حذف الفاتورة"
                                  >
                                    <HiOutlineTrash className={styles.deleteIcon} />
                                  </button>
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </>
                )}
              </div>
            </div>
          )}

          {showTreasuryModal && (
            <div className={styles.modalOverlay} onClick={handleCloseTreasuryModal} role="presentation">
              <div className={styles.modalContent} onClick={(e) => e.stopPropagation()} role="dialog">
                <div className={styles.modalHeader}>
                  <h3 className={styles.modalTitle}>{treasuryModalType === 'deposit' ? 'إضافة مبلغ للخزنة' : 'صرف من الخزنة'}</h3>
                  <button type="button" className={styles.modalCloseBtn} onClick={handleCloseTreasuryModal}>
                    ×
                  </button>
                </div>

                {showWarning && treasuryModalType === 'withdrawal' && (
                  <div className={styles.warningBox}>
                    <p>
                      ⚠️ تحذير: مبلغ الصرف ({formatNumber(parseFloat(treasuryAmount) || 0)} ج.م) أكبر من صافي الربح التشغيلي للفترة (
                      {formatNumber(netProfit)} ج.م) — أي أرباح المبيعات ناقص المصاريف، دون احتساب إيداع أو سحب الخزنة.
                    </p>
                    <p>يمكنك المتابعة؛ الصرف يُخصم من رصيد الخزنة النقدي فقط.</p>
                  </div>
                )}

                <form onSubmit={treasuryModalType === 'deposit' ? handleAddDeposit : handleWithdraw} className={styles.modalForm}>
                  <div className={styles.formGroup}>
                    <label className={styles.formLabel}>
                      المبلغ (ج.م) <span className={styles.required}>*</span>
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      className={styles.formInput}
                      value={treasuryAmount}
                      onChange={(e) => {
                        setTreasuryAmount(e.target.value);
                        if (treasuryModalType === 'withdrawal') {
                          const value = parseFloat(e.target.value) || 0;
                          setShowWarning(value > netProfit);
                        }
                      }}
                      required
                      placeholder="0.00"
                    />
                  </div>

                  <div className={styles.formGroup}>
                    <label className={styles.formLabel}>الوصف</label>
                    <textarea
                      className={styles.formTextarea}
                      value={treasuryDescription}
                      onChange={(e) => setTreasuryDescription(e.target.value)}
                      placeholder="أدخل وصف المعاملة (اختياري)"
                      rows={3}
                    />
                  </div>

                  <div className={styles.formGroup}>
                    <label className={styles.formLabel}>
                      التاريخ <span className={styles.required}>*</span>
                    </label>
                    <input type="date" className={styles.formInput} value={treasuryDate} onChange={(e) => setTreasuryDate(e.target.value)} required />
                  </div>

                  <div className={styles.modalActions}>
                    <button type="button" className={styles.cancelBtn} onClick={handleCloseTreasuryModal} disabled={isSavingTreasury}>
                      إلغاء
                    </button>
                    <button
                      type="submit"
                      className={`${styles.submitBtn} ${treasuryModalType === 'deposit' ? styles.depositSubmitBtn : styles.withdrawSubmitBtn}`}
                      disabled={isSavingTreasury}
                    >
                      {isSavingTreasury ? 'جاري الحفظ...' : treasuryModalType === 'deposit' ? 'إضافة' : 'صرف'}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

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

          {showConfirmModal && (
            <div className={styles.confirmModalOverlay} onClick={handleCancelConfirm} role="presentation">
              <div className={styles.confirmModalContent} onClick={(e) => e.stopPropagation()} role="dialog">
                <div className={styles.confirmModalHeader}>
                  <h3 className={styles.confirmModalTitle}>تأكيد الحذف</h3>
                </div>
                <div className={styles.confirmModalBody}>
                  <p className={styles.confirmModalMessage}>{confirmMessage}</p>
                </div>
                <div className={styles.confirmModalActions}>
                  <button type="button" className={styles.confirmCancelBtn} onClick={handleCancelConfirm}>
                    إلغاء
                  </button>
                  <button type="button" className={styles.confirmDeleteBtn} onClick={handleConfirm}>
                    حذف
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
