'use client';

import { useEffect, useState } from 'react';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { db } from '@/app/firebase';
import styles from './LowStockAlertModal.module.css';

const STORAGE_PREFIX = 'posnova_dashboardLowStockShown';

function sessionKeyForShop(shop) {
  const s = String(shop ?? '').trim();
  return s ? `${STORAGE_PREFIX}_${s}` : STORAGE_PREFIX;
}

export default function LowStockAlertModal({ shop }) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState([]);

  useEffect(() => {
    const shopKey = String(shop ?? '').trim();
    if (!shopKey || typeof window === 'undefined') return undefined;

    const storageKey = sessionKeyForShop(shopKey);
    if (sessionStorage.getItem(storageKey)) return undefined;

    let cancelled = false;

    (async () => {
      try {
        const q = query(collection(db, 'products'), where('shop', '==', shopKey));
        const snapshot = await getDocs(q);
        const list = snapshot.docs.map((d) => ({
          id: d.id,
          ...d.data()
        }));

        const low = list
          .filter((p) => {
            const qty = Number(p.quantity ?? 0);
            // جهاز بـ IMEI اتباع (كميته صفر) مش نقص مخزون
            const soldUniquePhone = p.type === 'phone' && p.serial && p.serial !== '0' && qty <= 0;
            return qty <= 3 && !soldUniquePhone;
          })
          .sort((a, b) => {
            const qa = Number(a.quantity ?? 0);
            const qb = Number(b.quantity ?? 0);
            if (qa !== qb) return qa - qb;
            const na = String(a.name ?? '');
            const nb = String(b.name ?? '');
            return na.localeCompare(nb, 'ar');
          });

        if (cancelled) return;
        if (low.length === 0) {
          return;
        }
        setItems(low);
        setOpen(true);
      } catch (error) {
        console.error('LowStockAlertModal fetch error:', error);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [shop]);

  const dismiss = () => {
    const shopKey = String(shop ?? '').trim();
    if (shopKey && typeof window !== 'undefined') {
      sessionStorage.setItem(sessionKeyForShop(shopKey), '1');
    }
    setOpen(false);
  };

  if (!open || items.length === 0) return null;

  return (
    <div className={styles.overlay} onClick={dismiss} role="presentation">
      <div className={styles.modal} onClick={(e) => e.stopPropagation()} role="dialog" aria-labelledby="lowStockTitle">
        <div className={styles.header}>
          <h2 id="lowStockTitle" className={styles.title}>
            تنبيه: مخزون منخفض
          </h2>
          <button type="button" className={styles.closeBtn} onClick={dismiss} aria-label="إغلاق">
            ×
          </button>
        </div>
        <p className={styles.subtitle}>
          المنتجات التالية كميتها في المخزن 3 أو أقل — يُنصح بمراجعة الطلب أو التوريد.
        </p>
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>الكود</th>
                <th>الاسم</th>
                <th>الكمية</th>
              </tr>
            </thead>
            <tbody>
              {items.map((p) => (
                <tr key={p.id}>
                  <td>{p.code ?? '—'}</td>
                  <td>{p.name ?? '—'}</td>
                  <td className={styles.qtyCell}>{Number(p.quantity ?? 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className={styles.footer}>
          <button type="button" className={styles.okBtn} onClick={dismiss}>
            حسناً
          </button>
        </div>
      </div>
    </div>
  );
}
