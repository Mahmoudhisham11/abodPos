'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { collection, deleteDoc, doc, getDoc, getDocs, query, setDoc, updateDoc, where } from 'firebase/firestore';
import { db } from '@/app/firebase';
import Topbar from '@/components/Dashboard/Topbar';
import Sidebar from '@/components/Dashboard/Sidebar';
import styles from './styles.module.css';
import { ROUTE_OVERRIDES_STORAGE_KEY, MANAGEABLE_ROUTES } from '@/lib/routeAccess';
import ForbiddenAccess from '@/components/ForbiddenAccess';
import useRoutePermission from '@/hooks/useRoutePermission';
import { hashProfitRevealPassword } from '@/lib/profitRevealHash';
import { HiOutlineEye, HiOutlineEyeSlash } from 'react-icons/hi2';

export default function SettingsPage() {
  const allowedSettings = useRoutePermission('/settings');
  const [isLoading, setIsLoading] = useState(true);
  const [isSavingName, setIsSavingName] = useState(false);
  const [isSavingPassword, setIsSavingPassword] = useState(false);
  const [isSavingRole, setIsSavingRole] = useState(false);
  const [isSavingShop, setIsSavingShop] = useState(false);

  const [currentUserDocId, setCurrentUserDocId] = useState('');
  const [currentEmail, setCurrentEmail] = useState('');
  const [currentShop, setCurrentShop] = useState('');
  const [currentRole, setCurrentRole] = useState('');

  const [nameInput, setNameInput] = useState('');
  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [users, setUsers] = useState([]);
  const [availableShops, setAvailableShops] = useState([]);
  const [userToDelete, setUserToDelete] = useState(null);
  const [showDeleteModal, setShowDeleteModal] = useState(false);

  const [permissionsUser, setPermissionsUser] = useState(null);
  const [permissionsDraft, setPermissionsDraft] = useState({});
  const [isSavingPermissions, setIsSavingPermissions] = useState(false);

  const [profitRevealPwdNew, setProfitRevealPwdNew] = useState('');
  const [profitRevealPwdConfirm, setProfitRevealPwdConfirm] = useState('');
  const [isSavingProfitReveal, setIsSavingProfitReveal] = useState(false);
  const [profitRevealConfigured, setProfitRevealConfigured] = useState(false);

  const [notification, setNotification] = useState({ show: false, message: '', type: 'success' });
  const notificationTimerRef = useRef(null);

  const isManager = currentRole === 'manager';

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

  useEffect(() => {
    if (notification.show) {
      if (notificationTimerRef.current) {
        clearTimeout(notificationTimerRef.current);
      }
      notificationTimerRef.current = setTimeout(() => {
        setNotification({ show: false, message: '', type: 'success' });
        notificationTimerRef.current = null;
      }, 2000);
    }

    return () => {
      if (notificationTimerRef.current) {
        clearTimeout(notificationTimerRef.current);
        notificationTimerRef.current = null;
      }
    };
  }, [notification.show]);

  const loadCurrentUser = async () => {
    const emailFromStorage = (typeof window !== 'undefined' ? localStorage.getItem('email') : '') || '';
    const shopFromStorage = (typeof window !== 'undefined' ? localStorage.getItem('shop') : '') || '';
    const roleFromStorage = (typeof window !== 'undefined' ? localStorage.getItem('role') : '') || '';
    const userNameFromStorage = (typeof window !== 'undefined' ? localStorage.getItem('userName') : '') || '';

    const normalizedEmail = emailFromStorage.trim().toLowerCase();
    setCurrentEmail(normalizedEmail);
    setCurrentShop(shopFromStorage);
    setCurrentRole(roleFromStorage);
    setNameInput(userNameFromStorage);
    setEmailInput(normalizedEmail);

    if (!normalizedEmail || !shopFromStorage) {
      setIsLoading(false);
      return;
    }

    const userQuery = query(collection(db, 'abodUsers'), where('email', '==', normalizedEmail));
    const userSnapshot = await getDocs(userQuery);

    if (!userSnapshot.empty) {
      const userDoc = userSnapshot.docs[0];
      const userData = userDoc.data();
      setCurrentUserDocId(userDoc.id);
      setNameInput(userData.name || userNameFromStorage || '');
      setPasswordInput(userData.password || '');
      setCurrentRole(userData.role || roleFromStorage || 'cashier');
      if (typeof window !== 'undefined') {
        localStorage.setItem('role', userData.role || roleFromStorage || 'cashier');
        const ro = userData.routeOverrides;
        if (ro && typeof ro === 'object' && !Array.isArray(ro) && Object.keys(ro).length > 0) {
          localStorage.setItem(ROUTE_OVERRIDES_STORAGE_KEY, JSON.stringify(ro));
        } else {
          localStorage.removeItem(ROUTE_OVERRIDES_STORAGE_KEY);
        }
        window.dispatchEvent(new CustomEvent('routeOverridesUpdated'));
      }
    }
  };

  const loadAllUsersForManager = async (mergeSessionShop) => {
    if (!isManager) {
      setUsers([]);
      setAvailableShops([]);
      return;
    }

    const usersSnapshot = await getDocs(collection(db, 'abodUsers'));
    const list = usersSnapshot.docs.map((item) => ({
      id: item.id,
      ...item.data()
    }));
    list.sort((a, b) => {
      const first = a.name || '';
      const second = b.name || '';
      return first.localeCompare(second, 'ar');
    });
    setUsers(list);

    const shopSet = new Set();
    list.forEach((u) => {
      const s = u.shop;
      if (s != null && String(s).trim()) shopSet.add(String(s).trim());
    });
    const sessionShop = mergeSessionShop ?? currentShop;
    if (sessionShop != null && String(sessionShop).trim()) {
      shopSet.add(String(sessionShop).trim());
    }
    setAvailableShops(Array.from(shopSet).sort((a, b) => a.localeCompare(b, 'ar')));
  };

  useEffect(() => {
    const init = async () => {
      setIsLoading(true);
      try {
        await loadCurrentUser();
      } catch (error) {
        console.error('Error loading current user:', error);
        showNotification('❌ حدث خطأ أثناء تحميل بيانات الحساب', 'error');
      } finally {
        setIsLoading(false);
      }
    };
    init();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (isManager) {
      loadAllUsersForManager().catch((error) => {
        console.error('Error loading users:', error);
        showNotification('❌ حدث خطأ أثناء تحميل المستخدمين', 'error');
      });
    } else {
      setUsers([]);
      setAvailableShops([]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isManager, currentShop]);

  useEffect(() => {
    if (!isManager || !String(currentShop || '').trim()) {
      setProfitRevealConfigured(false);
      return undefined;
    }
    const shopKey = String(currentShop).trim();
    let cancelled = false;
    (async () => {
      try {
        const snap = await getDoc(doc(db, 'shopSettings', shopKey));
        if (cancelled) return;
        const hex = snap.exists() ? snap.data()?.profitRevealPasswordSha256 : '';
        setProfitRevealConfigured(typeof hex === 'string' && hex.length > 0);
      } catch (error) {
        console.error('Error loading shop settings:', error);
        if (!cancelled) setProfitRevealConfigured(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isManager, currentShop]);

  const handleSaveProfitReveal = async (event) => {
    event.preventDefault();
    const shopKey = String(currentShop || '').trim();
    if (!shopKey) {
      showNotification('❌ لا يوجد فرع محدد للحساب', 'error');
      return;
    }
    if (!profitRevealPwdNew || profitRevealPwdNew.length < 4) {
      showNotification('❌ كلمة المرور يجب أن تكون 4 أحرف على الأقل', 'error');
      return;
    }
    if (profitRevealPwdNew !== profitRevealPwdConfirm) {
      showNotification('❌ التأكيد لا يطابق كلمة المرور الجديدة', 'error');
      return;
    }

    setIsSavingProfitReveal(true);
    try {
      const profitRevealPasswordSha256 = await hashProfitRevealPassword(profitRevealPwdNew, shopKey);
      await setDoc(
        doc(db, 'shopSettings', shopKey),
        { profitRevealPasswordSha256 },
        { merge: true }
      );
      setProfitRevealPwdNew('');
      setProfitRevealPwdConfirm('');
      setProfitRevealConfigured(true);
      showNotification('✅ تم حفظ كلمة مرور إظهار الربح للفرع الحالي');
    } catch (error) {
      console.error('Error saving profit reveal password:', error);
      showNotification('❌ حدث خطأ أثناء الحفظ', 'error');
    } finally {
      setIsSavingProfitReveal(false);
    }
  };

  const managerStats = useMemo(() => {
    if (!isManager) return { total: 0, managers: 0, cashiers: 0, branches: 0 };
    const base = users.reduce(
      (acc, user) => {
        acc.total += 1;
        if (user.role === 'manager') {
          acc.managers += 1;
        } else {
          acc.cashiers += 1;
        }
        return acc;
      },
      { total: 0, managers: 0, cashiers: 0, branches: 0 }
    );
    base.branches = availableShops.length;
    return base;
  }, [users, isManager, availableShops.length]);

  const handleUpdateName = async (event) => {
    event.preventDefault();
    const normalizedName = nameInput.trim();
    const normalizedEmail = emailInput.trim().toLowerCase();
    if (!normalizedName) {
      showNotification('❌ يرجى إدخال اسم صحيح', 'error');
      return;
    }
    if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      showNotification('❌ يرجى إدخال بريد إلكتروني صحيح', 'error');
      return;
    }
    if (!currentUserDocId) {
      showNotification('❌ تعذر تحديد الحساب الحالي', 'error');
      return;
    }

    setIsSavingName(true);
    try {
      const emailChanged = normalizedEmail !== currentEmail;
      if (emailChanged) {
        const existing = await getDocs(
          query(collection(db, 'abodUsers'), where('email', '==', normalizedEmail))
        );
        if (existing.docs.some((d) => d.id !== currentUserDocId)) {
          showNotification('❌ البريد الإلكتروني مستخدم بالفعل', 'error');
          return;
        }
      }

      await updateDoc(doc(db, 'abodUsers', currentUserDocId), {
        name: normalizedName,
        email: normalizedEmail
      });
      if (typeof window !== 'undefined') {
        localStorage.setItem('userName', normalizedName);
        localStorage.setItem('email', normalizedEmail);
      }
      setCurrentEmail(normalizedEmail);
      setEmailInput(normalizedEmail);
      if (isManager) {
        loadAllUsersForManager().catch(() => {});
      }
      showNotification('✅ تم تحديث بيانات الحساب بنجاح');
    } catch (error) {
      console.error('Error updating account:', error);
      showNotification('❌ حدث خطأ أثناء تحديث بيانات الحساب', 'error');
    } finally {
      setIsSavingName(false);
    }
  };

  const handleUpdatePassword = async (event) => {
    event.preventDefault();
    if (!passwordInput) {
      showNotification('❌ يرجى إدخال كلمة مرور جديدة', 'error');
      return;
    }
    if (passwordInput.length < 4) {
      showNotification('❌ كلمة المرور يجب أن تكون 4 أحرف على الأقل', 'error');
      return;
    }
    if (!currentUserDocId) {
      showNotification('❌ تعذر تحديد الحساب الحالي', 'error');
      return;
    }

    setIsSavingPassword(true);
    try {
      await updateDoc(doc(db, 'abodUsers', currentUserDocId), { password: passwordInput });
      showNotification('✅ تم تحديث كلمة المرور بنجاح');
    } catch (error) {
      console.error('Error updating password:', error);
      showNotification('❌ حدث خطأ أثناء تحديث كلمة المرور', 'error');
    } finally {
      setIsSavingPassword(false);
    }
  };

  const handleChangeUserRole = async (targetUser, nextRole) => {
    if (!targetUser?.id) return;

    const isSelf = targetUser.email?.toLowerCase?.() === currentEmail;
    if (isSelf && nextRole !== 'manager') {
      showNotification('❌ لا يمكن للمدير خفض دوره لحسابه الحالي', 'error');
      return;
    }

    setIsSavingRole(true);
    try {
      await updateDoc(doc(db, 'abodUsers', targetUser.id), { role: nextRole });
      await loadAllUsersForManager();
      showNotification('✅ تم تحديث الدور بنجاح');
    } catch (error) {
      console.error('Error updating user role:', error);
      showNotification('❌ حدث خطأ أثناء تحديث الدور', 'error');
    } finally {
      setIsSavingRole(false);
    }
  };

  const handleChangeUserShop = async (targetUser, nextShop) => {
    if (!targetUser?.id || nextShop == null) return;
    const trimmed = String(nextShop).trim();
    if (!trimmed) {
      showNotification('❌ يرجى اختيار فرع صالح', 'error');
      return;
    }
    const current = String(targetUser.shop || '').trim();
    if (current === trimmed) return;

    const isSelf = targetUser.email?.toLowerCase?.() === currentEmail;

    setIsSavingShop(true);
    try {
      await updateDoc(doc(db, 'abodUsers', targetUser.id), { shop: trimmed });
      if (isSelf && typeof window !== 'undefined') {
        localStorage.setItem('shop', trimmed);
        setCurrentShop(trimmed);
      }
      await loadAllUsersForManager(isSelf ? trimmed : undefined);
      showNotification('✅ تم تحديث الفرع بنجاح');
    } catch (error) {
      console.error('Error updating user shop:', error);
      showNotification('❌ حدث خطأ أثناء تحديث الفرع', 'error');
    } finally {
      setIsSavingShop(false);
    }
  };

  const askDeleteUser = (targetUser) => {
    setUserToDelete(targetUser);
    setShowDeleteModal(true);
  };

  const closeDeleteModal = () => {
    setShowDeleteModal(false);
    setUserToDelete(null);
  };

  const openPermissionsModal = (user) => {
    if (!user || user.role !== 'cashier') return;
    const ro = user.routeOverrides || {};
    const draft = {};
    MANAGEABLE_ROUTES.forEach(({ path }) => {
      if (!Object.prototype.hasOwnProperty.call(ro, path)) draft[path] = 'inherit';
      else draft[path] = ro[path] === true ? 'allow' : 'deny';
    });
    setPermissionsDraft(draft);
    setPermissionsUser(user);
  };

  const closePermissionsModal = () => {
    setPermissionsUser(null);
    setPermissionsDraft({});
  };

  const handleSavePermissions = async () => {
    if (!permissionsUser?.id) return;
    const next = {};
    MANAGEABLE_ROUTES.forEach(({ path }) => {
      const v = permissionsDraft[path];
      if (v === 'allow') next[path] = true;
      else if (v === 'deny') next[path] = false;
    });

    setIsSavingPermissions(true);
    try {
      await updateDoc(doc(db, 'abodUsers', permissionsUser.id), { routeOverrides: next });
      const isSelf = permissionsUser.email?.toLowerCase?.() === currentEmail?.toLowerCase?.();
      if (isSelf && typeof window !== 'undefined') {
        if (Object.keys(next).length > 0) {
          localStorage.setItem(ROUTE_OVERRIDES_STORAGE_KEY, JSON.stringify(next));
        } else {
          localStorage.removeItem(ROUTE_OVERRIDES_STORAGE_KEY);
        }
        window.dispatchEvent(new CustomEvent('routeOverridesUpdated'));
      }
      showNotification('✅ تم حفظ الصلاحيات');
      closePermissionsModal();
      await loadAllUsersForManager();
    } catch (error) {
      console.error('Error saving route permissions:', error);
      showNotification('❌ حدث خطأ أثناء حفظ الصلاحيات', 'error');
    } finally {
      setIsSavingPermissions(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!userToDelete?.id) return;

    const isSelf = userToDelete.email?.toLowerCase?.() === currentEmail;
    if (isSelf) {
      showNotification('❌ لا يمكن للمدير حذف حسابه الحالي', 'error');
      closeDeleteModal();
      return;
    }

    try {
      await deleteDoc(doc(db, 'abodUsers', userToDelete.id));
      showNotification('✅ تم حذف المستخدم بنجاح');
      closeDeleteModal();
      await loadAllUsersForManager();
    } catch (error) {
      console.error('Error deleting user:', error);
      showNotification('❌ حدث خطأ أثناء حذف المستخدم', 'error');
    }
  };

  if (isLoading) {
    return (
      <div className={styles.container}>
        <Topbar />
        <div className={styles.content}>
          <Sidebar />
          <main className={styles.main}>
            <div className={styles.loading}>جاري تحميل الإعدادات...</div>
          </main>
        </div>
      </div>
    );
  }

  if (!allowedSettings) {
    return <ForbiddenAccess />;
  }

  return (
    <div className={styles.container}>
      <Topbar />
      <div className={styles.content}>
        <Sidebar />
        <main className={styles.main}>
          <div className={styles.header}>
            <h1 className={styles.pageTitle}>الإعدادات</h1>
          </div>

          <div className={styles.grid}>
            <section className={styles.card}>
              <h2 className={styles.cardTitle}>بيانات الحساب</h2>
              <form className={styles.form} onSubmit={handleUpdateName}>
                <div className={styles.fieldGroup}>
                  <label className={styles.label}>الاسم</label>
                  <input
                    type="text"
                    className={styles.input}
                    value={nameInput}
                    onChange={(e) => setNameInput(e.target.value)}
                    placeholder="اكتب اسم الحساب"
                  />
                </div>
                <div className={styles.fieldGroup}>
                  <label className={styles.label}>البريد الإلكتروني</label>
                  <input
                    type="email"
                    className={styles.input}
                    value={emailInput}
                    onChange={(e) => setEmailInput(e.target.value)}
                    placeholder="اكتب البريد الإلكتروني"
                    autoComplete="email"
                  />
                </div>
                <div className={styles.fieldGroup}>
                  <label className={styles.label}>الفرع</label>
                  <input type="text" className={styles.input} value={currentShop} disabled />
                </div>
                <button className={styles.submitBtn} type="submit" disabled={isSavingName}>
                  {isSavingName ? 'جاري الحفظ...' : 'حفظ البيانات'}
                </button>
              </form>
            </section>

            <section className={styles.card}>
              <h2 className={styles.cardTitle}>كلمة المرور</h2>
              <form className={styles.form} onSubmit={handleUpdatePassword}>
                <div className={styles.fieldGroup}>
                  <label className={styles.label}>كلمة المرور الحالية (يمكنك تعديلها)</label>
                  <div className={styles.passwordWrap}>
                    <input
                      type={showPassword ? 'text' : 'password'}
                      className={`${styles.input} ${styles.passwordInput}`}
                      value={passwordInput}
                      onChange={(e) => setPasswordInput(e.target.value)}
                      placeholder="أدخل كلمة المرور"
                      autoComplete="current-password"
                    />
                    <button
                      type="button"
                      className={styles.passwordToggle}
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                      title={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                    >
                      {showPassword ? <HiOutlineEyeSlash /> : <HiOutlineEye />}
                    </button>
                  </div>
                </div>
                <button className={styles.submitBtn} type="submit" disabled={isSavingPassword}>
                  {isSavingPassword ? 'جاري الحفظ...' : 'تحديث كلمة المرور'}
                </button>
              </form>
            </section>
          </div>

          {isManager && String(currentShop || '').trim() && (
            <section className={styles.card}>
              <h2 className={styles.cardTitle}>كلمة مرور إظهار الربح (الكاشير)</h2>
              <p className={styles.cardHint}>
                يُخفى إجمالي الربح في نافذة إتمام الفاتورة عن الكاشير حتى يُدخل هذا الرمز. يُخزَّن
                للفرع الحالي فقط: <strong>{String(currentShop).trim()}</strong>
              </p>
              <p className={styles.cardHint}>
                الحالة:{' '}
                {profitRevealConfigured ? (
                  <span className={styles.badgeOn}>تم ضبط كلمة المرور</span>
                ) : (
                  <span className={styles.badgeOff}>لم يُضبط بعد — سيُطلب من المدير الإعداد أولاً</span>
                )}
              </p>
              <form className={styles.form} onSubmit={handleSaveProfitReveal}>
                <div className={styles.fieldGroup}>
                  <label className={styles.label}>كلمة المرور الجديدة</label>
                  <input
                    type="password"
                    className={styles.input}
                    value={profitRevealPwdNew}
                    onChange={(e) => setProfitRevealPwdNew(e.target.value)}
                    placeholder="أدخل كلمة مرور لإظهار الربح"
                    autoComplete="new-password"
                  />
                </div>
                <div className={styles.fieldGroup}>
                  <label className={styles.label}>تأكيد كلمة المرور</label>
                  <input
                    type="password"
                    className={styles.input}
                    value={profitRevealPwdConfirm}
                    onChange={(e) => setProfitRevealPwdConfirm(e.target.value)}
                    placeholder="أعد إدخال نفس كلمة المرور"
                    autoComplete="new-password"
                  />
                </div>
                <button className={styles.submitBtn} type="submit" disabled={isSavingProfitReveal}>
                  {isSavingProfitReveal ? 'جاري الحفظ...' : 'حفظ كلمة مرور الربح'}
                </button>
              </form>
            </section>
          )}

          {isManager && (
            <>
              <div className={styles.statsGrid}>
                <div className={styles.statCard}>
                  <p className={styles.statLabel}>إجمالي المستخدمين</p>
                  <p className={styles.statValue}>{managerStats.total}</p>
                </div>
                <div className={styles.statCard}>
                  <p className={styles.statLabel}>عدد المديرين</p>
                  <p className={styles.statValue}>{managerStats.managers}</p>
                </div>
                <div className={styles.statCard}>
                  <p className={styles.statLabel}>عدد الكاشير</p>
                  <p className={styles.statValue}>{managerStats.cashiers}</p>
                </div>
                <div className={styles.statCard}>
                  <p className={styles.statLabel}>عدد الفروع</p>
                  <p className={styles.statValue}>{managerStats.branches}</p>
                </div>
              </div>

              <section className={styles.tableCard}>
                <h2 className={styles.cardTitle}>إدارة جميع المستخدمين</h2>
                <div className={styles.tableWrap}>
                  <table className={styles.table}>
                    <thead>
                      <tr>
                        <th>الاسم</th>
                        <th>الإيميل</th>
                        <th>الفرع</th>
                        <th>الدور</th>
                        <th>الحالة</th>
                        <th>صلاحيات الصفحات</th>
                        <th>الإجراء</th>
                      </tr>
                    </thead>
                    <tbody>
                      {users.length === 0 ? (
                        <tr>
                          <td colSpan="7" className={styles.emptyRow}>
                            لا يوجد مستخدمون
                          </td>
                        </tr>
                      ) : (
                        users.map((user) => {
                          const isSelf = user.email?.toLowerCase?.() === currentEmail;
                          const userShop = String(user.shop || '').trim();
                          const shopOrphan = userShop && !availableShops.includes(userShop);
                          return (
                            <tr key={user.id}>
                              <td>{user.name || 'غير محدد'}</td>
                              <td>{user.email || '-'}</td>
                              <td>
                                <select
                                  className={styles.shopSelect}
                                  value={user.shop || ''}
                                  onChange={(e) => handleChangeUserShop(user, e.target.value)}
                                  disabled={isSavingShop || !availableShops.length}
                                >
                                  {!userShop && <option value="">— اختر الفرع —</option>}
                                  {shopOrphan && (
                                    <option value={userShop}>{userShop}</option>
                                  )}
                                  {availableShops.map((s) => (
                                    <option key={s} value={s}>
                                      {s}
                                    </option>
                                  ))}
                                </select>
                              </td>
                              <td>
                                <select
                                  className={styles.roleSelect}
                                  value={user.role || 'cashier'}
                                  onChange={(e) => handleChangeUserRole(user, e.target.value)}
                                  disabled={isSavingRole || isSelf}
                                >
                                  <option value="manager">manager</option>
                                  <option value="cashier">cashier</option>
                                </select>
                              </td>
                              <td>
                                <span className={user.isSubscribed === false ? styles.badgeOff : styles.badgeOn}>
                                  {user.isSubscribed === false ? 'غير مفعل' : 'مفعل'}
                                </span>
                              </td>
                              <td>
                                {user.role === 'cashier' ? (
                                  <button
                                    type="button"
                                    className={styles.permBtn}
                                    onClick={() => openPermissionsModal(user)}
                                  >
                                    تعديل الصلاحيات
                                  </button>
                                ) : (
                                  <span className={styles.permDash}>—</span>
                                )}
                              </td>
                              <td>
                                <button
                                  className={styles.deleteBtn}
                                  onClick={() => askDeleteUser(user)}
                                  disabled={isSelf}
                                  title={isSelf ? 'لا يمكن حذف الحساب الحالي' : 'حذف المستخدم'}
                                >
                                  حذف
                                </button>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          )}
        </main>
      </div>

      {permissionsUser && (
        <div className={styles.modalOverlay} onClick={closePermissionsModal} role="presentation">
          <div
            className={`${styles.modalContent} ${styles.permissionsModal}`}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-labelledby="permissions-modal-title"
          >
            <h3 id="permissions-modal-title" className={styles.modalTitle}>
              صلاحيات الصفحات — {permissionsUser.name || permissionsUser.email}
            </h3>
            <p className={styles.permissionsHint}>
              «افتراضي الدور» يطبّق سلوك الكاشير العادي. «مسموح» أو «ممنوع» يتجاوز ذلك لهذا المستخدم.
            </p>
            <div className={styles.permissionsList}>
              {MANAGEABLE_ROUTES.map(({ path, label }) => (
                <div key={path} className={styles.permissionRow}>
                  <span className={styles.permissionLabel}>{label}</span>
                  <select
                    className={styles.permissionSelect}
                    value={permissionsDraft[path] ?? 'inherit'}
                    onChange={(e) =>
                      setPermissionsDraft((d) => ({ ...d, [path]: e.target.value }))
                    }
                  >
                    <option value="inherit">افتراضي الدور</option>
                    <option value="allow">مسموح</option>
                    <option value="deny">ممنوع</option>
                  </select>
                </div>
              ))}
            </div>
            <div className={styles.modalActions}>
              <button
                type="button"
                className={styles.cancelBtn}
                onClick={closePermissionsModal}
                disabled={isSavingPermissions}
              >
                إلغاء
              </button>
              <button
                type="button"
                className={styles.confirmBtn}
                onClick={handleSavePermissions}
                disabled={isSavingPermissions}
              >
                {isSavingPermissions ? 'جاري الحفظ...' : 'حفظ'}
              </button>
            </div>
          </div>
        </div>
      )}

      {showDeleteModal && userToDelete && (
        <div className={styles.modalOverlay} onClick={closeDeleteModal}>
          <div className={styles.modalContent} onClick={(e) => e.stopPropagation()}>
            <h3 className={styles.modalTitle}>تأكيد حذف المستخدم</h3>
            <p className={styles.modalMessage}>
              {`هل أنت متأكد من حذف المستخدم «${userToDelete.name || userToDelete.email}»؟`}
            </p>
            <div className={styles.modalActions}>
              <button className={styles.cancelBtn} onClick={closeDeleteModal}>
                إلغاء
              </button>
              <button className={styles.confirmBtn} onClick={handleConfirmDelete}>
                حذف
              </button>
            </div>
          </div>
        </div>
      )}

      {notification.show && notification.message && (
        <div className={`${styles.notification} ${styles[notification.type]}`} onClick={hideNotification}>
          {notification.message}
        </div>
      )}
    </div>
  );
}
