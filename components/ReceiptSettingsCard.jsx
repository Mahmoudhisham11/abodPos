'use client';
import { useEffect, useState } from 'react';
import { setDoc } from 'firebase/firestore';
import { db } from '@/app/firebase';
import { shopSettingsRef } from '@/lib/shopCounters';
import { DEFAULT_RETURN_POLICY, loadReceiptSettings } from '@/lib/receiptSettings';

const FIELDS = [
  { key: 'shopDisplayName', label: 'اسم المحل في الفاتورة', placeholder: 'مثال: عبود موبايل' },
  { key: 'address', label: 'العنوان', placeholder: 'الشارع - المدينة' },
  { key: 'phone', label: 'رقم التليفون / واتساب', placeholder: '01xxxxxxxxx' },
  { key: 'taxNumber', label: 'الرقم الضريبي (لو مسجل)', placeholder: 'اختياري' },
  { key: 'commercialRegister', label: 'السجل التجاري (لو موجود)', placeholder: 'اختياري' },
];

/** إعدادات بيانات المحل اللي بتتطبع في الفاتورة — للمدير فقط */
export default function ReceiptSettingsCard({ shop, styles, onNotify }) {
  const [values, setValues] = useState(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    loadReceiptSettings(db, shop).then((r) => {
      if (!cancelled) setValues(r);
    });
    return () => {
      cancelled = true;
    };
  }, [shop]);

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!values) return;
    setIsSaving(true);
    try {
      const receipt = Object.fromEntries(
        Object.entries(values).map(([k, v]) => [k, String(v ?? '').trim()])
      );
      await setDoc(shopSettingsRef(db, shop), { receipt }, { merge: true });
      onNotify?.('✅ تم حفظ بيانات الفاتورة');
    } catch (error) {
      console.error('Error saving receipt settings:', error);
      onNotify?.('❌ حدث خطأ أثناء الحفظ', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <section className={styles.card}>
      <h2 className={styles.cardTitle}>بيانات المحل في الفاتورة</h2>
      <p className={styles.cardHint}>
        البيانات دي بتظهر في رأس وذيل الفاتورة المطبوعة للفرع: <strong>{shop}</strong>
      </p>
      {!values ? (
        <p className={styles.cardHint}>جاري التحميل...</p>
      ) : (
        <form className={styles.form} onSubmit={handleSubmit}>
          {FIELDS.map((f) => (
            <div key={f.key} className={styles.fieldGroup}>
              <label className={styles.label}>{f.label}</label>
              <input
                type="text"
                className={styles.input}
                value={values[f.key] || ''}
                onChange={(e) => setValues((prev) => ({ ...prev, [f.key]: e.target.value }))}
                placeholder={f.placeholder}
              />
            </div>
          ))}
          <div className={styles.fieldGroup}>
            <label className={styles.label}>سياسة الاستبدال والضمان (تظهر أسفل الفاتورة)</label>
            <textarea
              className={styles.input}
              rows={3}
              value={values.footerNote || ''}
              onChange={(e) => setValues((prev) => ({ ...prev, footerNote: e.target.value }))}
              placeholder={DEFAULT_RETURN_POLICY}
            />
          </div>
          <button className={styles.submitBtn} type="submit" disabled={isSaving}>
            {isSaving ? 'جاري الحفظ...' : 'حفظ بيانات الفاتورة'}
          </button>
        </form>
      )}
    </section>
  );
}
