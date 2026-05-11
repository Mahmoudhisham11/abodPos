import { collection, getDocs, query, where } from 'firebase/firestore';

export function parseDateRange(fromDateStr, toDateStr) {
  let fromDateObj = null;
  let toDateObj = null;
  if (fromDateStr) {
    fromDateObj = new Date(fromDateStr);
    fromDateObj.setHours(0, 0, 0, 0);
  }
  if (toDateStr) {
    toDateObj = new Date(toDateStr);
    toDateObj.setHours(23, 59, 59, 999);
  }
  return { fromDateObj, toDateObj };
}

export function extractDocDate(data) {
  if (data.date?.toDate) return data.date.toDate();
  if (data.date instanceof Date) return data.date;
  if (data.createdAt?.toDate) return data.createdAt.toDate();
  if (data.createdAt instanceof Date) return data.createdAt;
  return null;
}

export function shouldIncludeDocByDate(data, fromDateObj, toDateObj) {
  if (!fromDateObj && !toDateObj) return true;
  const d = extractDocDate(data);
  if (!d) return false;
  if (fromDateObj && d < fromDateObj) return false;
  if (toDateObj && d > toDateObj) return false;
  return true;
}

export function dayKey(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** مجموعة `reports`: حقل commation غالبًا كنص */
function parseCommation(raw) {
  if (raw == null || raw === '') return 0;
  const n = typeof raw === 'number' ? raw : parseFloat(String(raw).trim().replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
}

export async function loadShopMetrics(db, shop, fromDateStr, toDateStr) {
  const { fromDateObj, toDateObj } = parseDateRange(fromDateStr, toDateStr);
  const dailySalesMap = new Map();
  const dailyExpensesMap = new Map();

  let totalSales = 0;
  let totalProfit = 0;
  let paymentCash = 0;
  let paymentWallet = 0;
  let paymentOther = 0;
  let invoiceCount = 0;

  try {
    const reportsQuery = query(collection(db, 'abodReports'), where('shop', '==', shop));
    const reportsSnapshot = await getDocs(reportsQuery);
    reportsSnapshot.forEach((docSnap) => {
      const data = docSnap.data();
      if (!shouldIncludeDocByDate(data, fromDateObj, toDateObj)) return;
      const t = data.total || 0;
      const p = data.totalProfit || 0;
      totalSales += t;
      totalProfit += p;
      invoiceCount += 1;
      const pm = String(data.paymentMethod || 'cash').toLowerCase();
      if (pm === 'wallet') paymentWallet += t;
      else if (pm === 'ajal') paymentOther += t;
      else paymentCash += t;

      const d = extractDocDate(data);
      if (d) {
        const key = dayKey(d);
        const prev = dailySalesMap.get(key) || { sales: 0, profit: 0 };
        dailySalesMap.set(key, {
          sales: prev.sales + t,
          profit: prev.profit + p,
        });
      }
    });
  } catch (e) {
    console.error('abodReports', e);
  }

  let totalExpenses = 0;
  let expenseCount = 0;
  try {
    const expensesQuery = query(collection(db, 'expensesReports'), where('shop', '==', shop));
    const expensesSnapshot = await getDocs(expensesQuery);
    expensesSnapshot.forEach((docSnap) => {
      const data = docSnap.data();
      if (!shouldIncludeDocByDate(data, fromDateObj, toDateObj)) return;
      const amt = data.amount || 0;
      totalExpenses += amt;
      expenseCount += 1;
      const d = extractDocDate(data);
      if (d) {
        const key = dayKey(d);
        dailyExpensesMap.set(key, (dailyExpensesMap.get(key) || 0) + amt);
      }
    });
  } catch (e) {
    console.error('expensesReports', e);
  }

  let treasuryDeposits = 0;
  let treasuryWithdrawals = 0;
  try {
    const treasuryQuery = query(collection(db, 'treasury'), where('shop', '==', shop));
    const treasurySnapshot = await getDocs(treasuryQuery);
    treasurySnapshot.forEach((docSnap) => {
      const data = docSnap.data();
      if (!shouldIncludeDocByDate(data, fromDateObj, toDateObj)) return;
      if (data.type === 'deposit') treasuryDeposits += data.amount || 0;
      else if (data.type === 'withdrawal') treasuryWithdrawals += data.amount || 0;
    });
  } catch (e) {
    console.error('treasury', e);
  }

  let reportsCommationTotal = 0;
  try {
    const cashReportsQuery = query(collection(db, 'reports'), where('shop', '==', shop));
    const cashReportsSnapshot = await getDocs(cashReportsQuery);
    cashReportsSnapshot.forEach((docSnap) => {
      const data = docSnap.data();
      reportsCommationTotal += parseCommation(data.commation);
    });
  } catch (e) {
    console.error('reports', e);
  }

  const netSales = totalSales - totalExpenses;
  const displayTreasury = netSales + treasuryDeposits - treasuryWithdrawals;
  const netProfit = totalProfit - totalExpenses;
  const profitStatus = netProfit < 0 ? 'loss' : 'profit';

  return {
    shop,
    totalSales,
    totalProfit,
    totalExpenses,
    netProfit,
    displayTreasury,
    treasuryDeposits,
    treasuryWithdrawals,
    profitStatus,
    dailySalesMap,
    dailyExpensesMap,
    paymentCash,
    paymentWallet,
    paymentOther,
    invoiceCount,
    expenseCount,
    reportsCommationTotal,
  };
}

export function metricsToDailyTrend(metrics) {
  const keys = new Set([...metrics.dailySalesMap.keys(), ...metrics.dailyExpensesMap.keys()]);
  const sorted = Array.from(keys).sort();
  return sorted.map((dateKey) => {
    const s = metrics.dailySalesMap.get(dateKey) || { sales: 0, profit: 0 };
    const exp = metrics.dailyExpensesMap.get(dateKey) || 0;
    return {
      dateKey,
      label: dateKey.slice(5),
      sales: s.sales,
      profit: s.profit,
      expenses: exp,
    };
  });
}
