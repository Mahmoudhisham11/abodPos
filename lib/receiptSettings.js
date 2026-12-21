import { getDoc } from 'firebase/firestore';
import { shopSettingsRef } from './shopCounters';

export const DEFAULT_RETURN_POLICY =
  'الاستبدال أو الاسترجاع خلال 14 يوم بالفاتورة والعلبة الأصلية وبحالة سليمة. الإكسسوارات المفتوحة والشاشات المركبة لا تسترد. الضمان لا يشمل الكسر أو سوء الاستخدام أو السوائل.';

export const EMPTY_RECEIPT_SETTINGS = {
  shopDisplayName: '',
  address: '',
  phone: '',
  taxNumber: '',
  commercialRegister: '',
  footerNote: DEFAULT_RETURN_POLICY,
};

/** بيانات المحل اللي بتظهر في الفاتورة (محفوظة في shopSettings/{shop}.receipt) */
export async function loadReceiptSettings(db, shop) {
  if (!String(shop || '').trim()) return { ...EMPTY_RECEIPT_SETTINGS };
  try {
    const snap = await getDoc(shopSettingsRef(db, shop));
    const r = snap.exists() ? snap.data()?.receipt : null;
    return { ...EMPTY_RECEIPT_SETTINGS, ...(r && typeof r === 'object' ? r : {}) };
  } catch (error) {
    console.error('loadReceiptSettings', error);
    return { ...EMPTY_RECEIPT_SETTINGS };
  }
}
