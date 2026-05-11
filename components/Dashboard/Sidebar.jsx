'use client';
import { useState, useEffect } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import styles from './Sidebar.module.css';
import { canAccessRoute, readRouteOverridesClient } from '@/lib/routeAccess';
import { HiOutlineViewGrid } from 'react-icons/hi';
import { HiOutlineCube } from 'react-icons/hi';
import { HiOutlineChevronDown, HiOutlineChevronUp } from 'react-icons/hi';
import { HiOutlineMinusCircle } from 'react-icons/hi';
import { HiOutlinePlus } from 'react-icons/hi2';
import { HiOutlineListBullet } from 'react-icons/hi2';
import { HiOutlineArrowUturnLeft } from 'react-icons/hi2';
import { HiOutlineChartBar } from 'react-icons/hi2';
import { HiOutlineDocumentText } from 'react-icons/hi2';
import { HiOutlineBanknotes } from 'react-icons/hi2';
import { HiOutlineCog6Tooth } from 'react-icons/hi2';

export default function Sidebar({ activeNav = 'لوحة التحكم' }) {
  const router = useRouter();
  const pathname = usePathname();
  const [isProductsOpen, setIsProductsOpen] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const [accessTick, setAccessTick] = useState(0);
  /** منع اختلاف hydration: لا نقرأ localStorage إلا بعد mount على العميل */
  const [hasMounted, setHasMounted] = useState(false);

  useEffect(() => {
    setHasMounted(true);
  }, []);

  useEffect(() => {
    const bump = () => setAccessTick((t) => t + 1);
    if (typeof window === 'undefined') return undefined;
    window.addEventListener('routeOverridesUpdated', bump);
    return () => window.removeEventListener('routeOverridesUpdated', bump);
  }, []);

  const role =
    hasMounted && typeof window !== 'undefined' ? localStorage.getItem('role') || '' : '';
  const overrides = hasMounted ? readRouteOverridesClient() : {};
  void accessTick;
  const can = (path) => canAccessRoute(role, path, overrides);

  const showProductsNav = can('/add-product') || can('/products');

  // الاستماع لحدث فتح/إغلاق Sidebar
  useEffect(() => {
    const handleSidebarToggle = (event) => {
      setIsOpen(event.detail);
    };

    window.addEventListener('sidebarToggle', handleSidebarToggle);
    return () => window.removeEventListener('sidebarToggle', handleSidebarToggle);
  }, []);

  // فتح القائمة المنسدلة تلقائياً إذا كان المستخدم في صفحة منتجات
  useEffect(() => {
    if (pathname === '/add-product' || pathname === '/products') {
      setIsProductsOpen(true);
    }
  }, [pathname]);

  const closeSidebar = () => {
    if (window.innerWidth <= 1024) {
      setIsOpen(false);
      window.dispatchEvent(new CustomEvent('sidebarToggle', { detail: false }));
    }
  };

  const handleDashboardClick = () => {
    router.push('/');
    closeSidebar();
  };

  const handleAddProductClick = () => {
    router.push('/add-product');
    setIsProductsOpen(false);
    closeSidebar();
  };

  const handleViewProductsClick = () => {
    router.push('/products');
    setIsProductsOpen(false);
    closeSidebar();
  };

  const handleExpensesClick = () => {
    router.push('/expenses');
    closeSidebar();
  };

  const handleReturnsClick = () => {
    router.push('/returns');
    closeSidebar();
  };

  const handleReportsClick = () => {
    router.push('/reports');
    closeSidebar();
  };

  const handleInvoicesClick = () => {
    router.push('/invoices');
    closeSidebar();
  };

  const handleDebtsClick = () => {
    router.push('/debts');
    closeSidebar();
  };

  const handleSettingsClick = () => {
    router.push('/settings');
    closeSidebar();
  };

  // التحقق من أن الصفحة الحالية هي صفحة منتجات
  const isProductsPage = pathname === '/add-product' || pathname === '/products';

  return (
    <>
      {/* Overlay للموبايل */}
      <div 
        className={`${styles.overlay} ${isOpen ? styles.show : ''}`}
        onClick={() => {
          setIsOpen(false);
          window.dispatchEvent(new CustomEvent('sidebarToggle', { detail: false }));
        }}
      />
      <aside className={`${styles.sidebar} ${isOpen ? styles.open : ''}`}>
      {!hasMounted ? (
        <div className={styles.navPending} aria-hidden />
      ) : (
        <>
      {can('/') && (
      <button
        className={`${styles.navItem} ${pathname === '/' ? styles.active : ''}`}
        onClick={handleDashboardClick}
      >
        <HiOutlineViewGrid className={styles.navIcon} />
        <span>لوحة التحكم</span>
      </button>
      )}

      {/* المنتجات مع قائمة منسدلة */}
      {showProductsNav && (
      <div className={styles.dropdownContainer}>
        <button
          className={`${styles.navItem} ${styles.dropdownToggle} ${isProductsPage ? styles.active : ''}`}
          onClick={() => setIsProductsOpen(!isProductsOpen)}
        >
          <HiOutlineCube className={styles.navIcon} />
          <span>المنتجات</span>
          {isProductsOpen ? (
            <HiOutlineChevronUp className={styles.dropdownIcon} />
          ) : (
            <HiOutlineChevronDown className={styles.dropdownIcon} />
          )}
        </button>

        {isProductsOpen && (
          <div className={styles.dropdownMenu}>
            {can('/add-product') && (
            <button
              className={`${styles.dropdownItem} ${pathname === '/add-product' ? styles.active : ''}`}
              onClick={handleAddProductClick}
            >
              <HiOutlinePlus className={styles.dropdownItemIcon} />
              <span>إضافة منتج</span>
            </button>
            )}
            {can('/products') && (
            <button
              className={`${styles.dropdownItem} ${pathname === '/products' ? styles.active : ''}`}
              onClick={handleViewProductsClick}
            >
              <HiOutlineListBullet className={styles.dropdownItemIcon} />
              <span>عرض المنتجات</span>
            </button>
            )}
          </div>
        )}
      </div>
      )}

      {/* المصاريف */}
      {can('/expenses') && (
      <button
        className={`${styles.navItem} ${pathname === '/expenses' ? styles.active : ''}`}
        onClick={handleExpensesClick}
      >
        <HiOutlineMinusCircle className={styles.navIcon} />
        <span>المصاريف</span>
      </button>
      )}

      {/* المرتجعات */}
      {can('/returns') && (
      <button
        className={`${styles.navItem} ${pathname === '/returns' ? styles.active : ''}`}
        onClick={handleReturnsClick}
      >
        <HiOutlineArrowUturnLeft className={styles.navIcon} />
        <span>المرتجعات</span>
      </button>
      )}

      {/* الفواتير */}
      {can('/invoices') && (
      <button
        className={`${styles.navItem} ${pathname === '/invoices' ? styles.active : ''}`}
        onClick={handleInvoicesClick}
      >
        <HiOutlineDocumentText className={styles.navIcon} />
        <span>الفواتير</span>
      </button>
      )}

      {/* الديون */}
      {can('/debts') && (
      <button
        className={`${styles.navItem} ${pathname === '/debts' ? styles.active : ''}`}
        onClick={handleDebtsClick}
      >
        <HiOutlineBanknotes className={styles.navIcon} />
        <span>الديون</span>
      </button>
      )}

      {/* التقارير */}
      {can('/reports') && (
      <button
        className={`${styles.navItem} ${pathname === '/reports' ? styles.active : ''}`}
        onClick={handleReportsClick}
      >
        <HiOutlineChartBar className={styles.navIcon} />
        <span>التقارير</span>
      </button>
      )}

      {/* الإعدادات */}
      {can('/settings') && (
      <button
        className={`${styles.navItem} ${pathname === '/settings' ? styles.active : ''}`}
        onClick={handleSettingsClick}
      >
        <HiOutlineCog6Tooth className={styles.navIcon} />
        <span>الإعدادات</span>
      </button>
      )}
    </>
      )}
    </aside>
    </>
  );
}

