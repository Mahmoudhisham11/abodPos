/**
 * عدادات ثابتة لكل فرع (رقم الفاتورة، كود المنتج، رقم المرتجع) محفوظة في shopSettings/{shop}.
 * العداد لا يرجع للخلف أبداً، فلا يتكرر رقم فاتورة ولا كود منتج حتى لو اتمسح منتج.
 * الزيادة تتم داخل Transaction عشان جهازين ميطلعوش نفس الرقم.
 */
import { collection, doc, getDoc, getDocs, query, runTransaction, where } from 'firebase/firestore';

export const FIRST_INVOICE_NUMBER = 1001;
export const FIRST_PRODUCT_CODE = 1000;

/** أرقام الفواتير القديمة للآجل كانت Date.now() (13 خانة) — نتجاهلها عند حساب التسلسل */
const MAX_SEQUENTIAL_NUMBER = 1e9;

export function shopKeyOf(shop) {
  return String(shop ?? '').trim();
}

export function shopSettingsRef(db, shop) {
  return doc(db, 'shopSettings', shopKeyOf(shop));
}

function toInt(value) {
  const n = typeof value === 'number' ? value : parseInt(String(value ?? ''), 10);
  return Number.isFinite(n) ? n : null;
}

async function maxFromCollection(db, collectionName, shop, pick) {
  try {
    const snap = await getDocs(query(collection(db, collectionName), where('shop', '==', shop)));
    let max = null;
    snap.forEach((d) => {
      for (const v of pick(d.data())) {
        const n = toInt(v);
        if (n != null && n < MAX_SEQUENTIAL_NUMBER && (max == null || n > max)) max = n;
      }
    });
    return max;
  } catch (error) {
    console.error(`maxFromCollection(${collectionName})`, error);
    return null;
  }
}

/** أول مرة فقط: نبدأ العداد من أكبر رقم فاتورة موجود في المبيعات والتقارير */
async function computeInitialInvoiceNumber(db, shop) {
  const pick = (data) => [data.invoiceNumber];
  const values = await Promise.all([
    maxFromCollection(db, 'sales', shop, pick),
    maxFromCollection(db, 'abodReports', shop, pick),
  ]);
  const max = Math.max(FIRST_INVOICE_NUMBER - 1, ...values.filter((v) => v != null));
  return max;
}

/** أول مرة فقط: أكبر كود في المخزون الحالي أو في أي فاتورة قديمة (لأن منتجات كانت بتتمسح) */
async function computeInitialProductCode(db, shop) {
  const pickItems = (data) => (Array.isArray(data.items) ? data.items.map((i) => i?.productCode) : []);
  const values = await Promise.all([
    maxFromCollection(db, 'products', shop, (data) => [data.code]),
    maxFromCollection(db, 'sales', shop, pickItems),
    maxFromCollection(db, 'abodReports', shop, pickItems),
  ]);
  return Math.max(FIRST_PRODUCT_CODE - 1, ...values.filter((v) => v != null));
}

const INITIALIZERS = {
  lastInvoiceNumber: computeInitialInvoiceNumber,
  lastProductCode: computeInitialProductCode,
  lastReturnNumber: async () => 0,
};

/**
 * يرجع القيمة الحالية للعداد (أو القيمة الابتدائية المحسوبة لو العداد مش موجود).
 * تُستدعى قبل الـ Transaction لأن الاستعلامات مش مسموحة جوه Transaction.
 */
export async function getCounterBase(db, shop, field) {
  const snap = await getDoc(shopSettingsRef(db, shop));
  const current = toInt(snap.exists() ? snap.data()?.[field] : null);
  if (current != null) return current;
  return INITIALIZERS[field](db, shop);
}

/**
 * داخل Transaction: يحجز `count` أرقام متتالية ويرجع أولهم.
 * لازم يتنادى قبل أي tx.set/tx.update (قاعدة Firestore: كل القراءات قبل الكتابات).
 */
export async function reserveInTransaction(tx, db, shop, field, base, count = 1) {
  const ref = shopSettingsRef(db, shop);
  const snap = await tx.get(ref);
  const stored = toInt(snap.exists() ? snap.data()?.[field] : null);
  const current = stored != null ? stored : base;
  const first = current + 1;
  const last = current + count;
  return {
    first,
    commit: () => tx.set(ref, { [field]: last }, { merge: true }),
  };
}

/** حجز أكواد منتجات (Transaction مستقلة) */
export async function reserveProductCodes(db, shop, count = 1) {
  const base = await getCounterBase(db, shop, 'lastProductCode');
  return runTransaction(db, async (tx) => {
    const r = await reserveInTransaction(tx, db, shop, 'lastProductCode', base, count);
    r.commit();
    return r.first;
  });
}

/** للعرض فقط: الكود المتوقع للمنتج الجاي */
export async function peekNextProductCode(db, shop) {
  return (await getCounterBase(db, shop, 'lastProductCode')) + 1;
}
