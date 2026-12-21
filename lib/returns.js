/**
 * منطق المرتجع الموحد (فواتير اليوم في sales + الفواتير المقفولة في abodReports).
 *
 * المبدأ المحاسبي:
 *  - الفاتورة الأصلية لا تُعدل أرقامها ولا تُحذف (تفضل سجل للمراجعة)، بيتسجل عليها
 *    returnedQuantity لكل سطر + قائمة returns (إشعارات المرتجع) + returnedAmount/returnedProfit.
 *  - أثر المرتجع على التقارير بيتسجل مرة واحدة بس عن طريق مصروفين مميزين بـ kind:
 *      return_amount  → يخصم من صافي المبيعات فقط
 *      return_profit  → يخصم من صافي الربح فقط
 *  - الكمية بترجع للمخزن داخل نفس الـ Transaction.
 */
import { collection, doc, runTransaction, Timestamp } from 'firebase/firestore';
import { roundMoney } from './money';
import { getCounterBase, reserveInTransaction } from './shopCounters';

export const RETURN_AMOUNT_KIND = 'return_amount';
export const RETURN_PROFIT_KIND = 'return_profit';

export function isPhoneItem(item) {
  return item?.type === 'phone' || item?.battery !== undefined;
}

/** سعر القطعة بعد الخصم كما اتباعت */
export function itemFinalUnitPrice(item) {
  if (item?.finalPrice != null && Number.isFinite(Number(item.finalPrice))) return Number(item.finalPrice);
  return (Number(item?.unitPrice) || 0) - (Number(item?.itemDiscount) || 0);
}

export function returnableQuantity(item) {
  return Math.max(0, (Number(item?.quantity) || 0) - (Number(item?.returnedQuantity) || 0));
}

/**
 * يصنف المصروف: return_amount | return_profit | regular
 * (يدعم المصروفات القديمة اللي كانت بتتميز بالوصف فقط)
 */
export function classifyExpense(data) {
  if (data?.kind === RETURN_AMOUNT_KIND || data?.kind === RETURN_PROFIT_KIND) return data.kind;
  const description = String(data?.description || '');
  if (description.includes('(مبلغ)')) return RETURN_AMOUNT_KIND;
  if (description.includes('(ربح)')) return RETURN_PROFIT_KIND;
  return 'regular';
}

/** تجميع المصروفات بشكل صحيح: العادي يخصم من الاتنين، ومصروفات المرتجع كل واحد من ناحيته */
export function splitExpenses(rows) {
  let regular = 0;
  let returnAmount = 0;
  let returnProfit = 0;
  for (const data of rows) {
    const amount = Number(data?.amount) || 0;
    const kind = classifyExpense(data);
    if (kind === RETURN_AMOUNT_KIND) returnAmount += amount;
    else if (kind === RETURN_PROFIT_KIND) returnProfit += amount;
    else regular += amount;
  }
  return {
    regular: roundMoney(regular),
    returnAmount: roundMoney(returnAmount),
    returnProfit: roundMoney(returnProfit),
    /** فلوس خرجت فعلاً: مصاريف عادية + مبالغ مرتجعة للعملاء */
    cashOut: roundMoney(regular + returnAmount),
    /** ما يخصم من صافي المبيعات */
    salesDeduction: roundMoney(regular + returnAmount),
    /** ما يخصم من صافي الربح */
    profitDeduction: roundMoney(regular + returnProfit),
  };
}

/**
 * @param {object} p
 * @param {import('firebase/firestore').Firestore} p.db
 * @param {string} p.shop
 * @param {'sales'|'abodReports'} p.sourceCollection
 * @param {string} p.invoiceId
 * @param {number} p.itemIndex
 * @param {number} p.quantity
 * @param {number} [p.refundAmount] مبلغ مختلف يرجع للعميل (للموبايلات المستعملة مثلاً) — افتراضياً سعر البيع بعد الخصم
 * @param {string} [p.cashierName]
 */
export async function processItemReturn({
  db,
  shop,
  sourceCollection,
  invoiceId,
  itemIndex,
  quantity,
  refundAmount,
  cashierName = '',
}) {
  const qty = parseInt(String(quantity), 10);
  if (!Number.isFinite(qty) || qty < 1) throw new Error('الكمية المدخلة غير صحيحة');

  const returnBase = await getCounterBase(db, shop, 'lastReturnNumber');
  const invoiceRef = doc(db, sourceCollection, invoiceId);
  const amountExpenseRef = doc(collection(db, 'expenses'));
  const profitExpenseRef = doc(collection(db, 'expenses'));

  return runTransaction(db, async (tx) => {
    // ===== القراءات =====
    const invoiceSnap = await tx.get(invoiceRef);
    if (!invoiceSnap.exists()) throw new Error('الفاتورة غير موجودة');
    const invoice = invoiceSnap.data();
    const items = Array.isArray(invoice.items) ? invoice.items.map((i) => ({ ...i })) : [];
    const item = items[itemIndex];
    if (!item) throw new Error('الصنف غير موجود في الفاتورة');

    const available = returnableQuantity(item);
    if (qty > available) {
      throw new Error(`أقصى كمية ممكن ترجع من «${item.productName}» هي ${available}`);
    }

    const productRef = item.productId ? doc(db, 'products', item.productId) : null;
    const productSnap = productRef ? await tx.get(productRef) : null;
    const counter = await reserveInTransaction(tx, db, shop, 'lastReturnNumber', returnBase, 1);

    // ===== الحسابات =====
    const unitFinal = itemFinalUnitPrice(item);
    const maxRefund = roundMoney(unitFinal * qty);
    let amount = maxRefund;
    if (refundAmount != null && refundAmount !== '') {
      const r = roundMoney(refundAmount);
      if (!(r > 0)) throw new Error('قيمة المرتجع يجب أن تكون أكبر من صفر');
      if (r > maxRefund + 0.001) {
        throw new Error(`قيمة المرتجع لا يمكن أن تزيد عن المدفوع في الصنف (${maxRefund})`);
      }
      amount = r;
    }
    const cost = roundMoney((Number(item.buyPrice) || 0) * qty);
    // الربح اللي هيتخصم = المبلغ المرتجع − تكلفة البضاعة اللي رجعت المخزن
    const profit = roundMoney(Math.max(0, amount - cost));
    const returnNumber = counter.first;
    const now = new Date();

    // ===== الكتابات =====
    counter.commit();

    if (productRef) {
      if (productSnap?.exists()) {
        const currentQty = Number(productSnap.data().quantity) || 0;
        tx.update(productRef, { quantity: currentQty + qty });
      } else {
        // المنتج اتمسح يدوياً: نعيد إنشاءه بنفس المعرف والكود
        const productData = {
          name: item.productName || '',
          quantity: qty,
          buyPrice: Number(item.buyPrice) || 0,
          sellPrice: Number(item.sellPrice ?? item.unitPrice) || 0,
          type: isPhoneItem(item) ? 'phone' : item.type || 'accessory',
          shop,
          date: now,
        };
        if (item.productCode != null && item.productCode !== '') productData.code = item.productCode;
        if (item.barcode) productData.barcode = item.barcode;
        if (isPhoneItem(item)) {
          productData.battery = item.battery || '';
          productData.storage = item.storage || '';
          productData.serial = item.serial || '';
          productData.box = item.box !== undefined ? item.box : true;
          productData.tax = item.tax !== undefined ? item.tax : false;
          if (item.warrantyMonths != null) productData.warrantyMonths = item.warrantyMonths;
        }
        tx.set(productRef, productData);
      }
    }

    items[itemIndex] = { ...item, returnedQuantity: (Number(item.returnedQuantity) || 0) + qty };
    const returnEntry = {
      returnNumber,
      itemIndex,
      productId: item.productId || '',
      productCode: item.productCode ?? '',
      productName: item.productName || '',
      serial: item.serial || '',
      quantity: qty,
      amount,
      profit,
      cashierName,
      date: Timestamp.fromDate(now),
    };
    const returns = Array.isArray(invoice.returns) ? [...invoice.returns, returnEntry] : [returnEntry];
    tx.update(invoiceRef, {
      items,
      returns,
      returnedAmount: roundMoney((Number(invoice.returnedAmount) || 0) + amount),
      returnedProfit: roundMoney((Number(invoice.returnedProfit) || 0) + profit),
    });

    const common = {
      shop,
      invoiceNumber: invoice.invoiceNumber ?? '',
      returnNumber,
      productId: item.productId || '',
      createdBy: cashierName,
      date: Timestamp.fromDate(now),
      createdAt: now,
    };
    tx.set(amountExpenseRef, {
      ...common,
      kind: RETURN_AMOUNT_KIND,
      amount,
      description: `مرتجع رقم ${returnNumber} - ${item.productName} (مبلغ)`,
    });
    if (profit > 0) {
      tx.set(profitExpenseRef, {
        ...common,
        kind: RETURN_PROFIT_KIND,
        amount: profit,
        description: `مرتجع رقم ${returnNumber} - ${item.productName} (ربح)`,
      });
    }

    return {
      returnNumber,
      amount,
      profit,
      quantity: qty,
      item,
      invoice: { id: invoiceId, ...invoice, items, returns },
      date: now.toISOString(),
    };
  });
}

/** نسخة قابلة للطباعة من إشعار المرتجع (تتحفظ في localStorage وتتطبع من /resete) */
export function buildPrintableReturn(result, cashierName = '') {
  const { item, invoice } = result;
  return {
    docType: 'return',
    returnNumber: result.returnNumber,
    invoiceNumber: invoice.invoiceNumber,
    customerName: invoice.customerName || '',
    customerPhone: invoice.customerPhone || '',
    cashierName,
    date: result.date,
    originalDate: invoice.date?.toDate ? invoice.date.toDate().toISOString() : invoice.date || null,
    paymentMethod: invoice.paymentMethod || 'cash',
    items: [
      {
        ...item,
        quantity: result.quantity,
        finalPrice: roundMoney(result.amount / result.quantity),
        totalPrice: result.amount,
        itemDiscount: 0,
      },
    ],
    total: result.amount,
  };
}
