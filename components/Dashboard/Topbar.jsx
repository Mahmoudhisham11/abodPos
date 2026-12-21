'use client';
import { useState, useEffect, useRef } from 'react';
import styles from './Topbar.module.css';
import { IoIosArrowDown } from 'react-icons/io';
import { BiLogOutCircle } from 'react-icons/bi';
import { HiOutlineSun } from 'react-icons/hi';
import { HiOutlineMoon } from 'react-icons/hi';
import { HiOutlineComputerDesktop } from 'react-icons/hi2';
import { HiOutlineXCircle } from 'react-icons/hi2';
import { usePathname } from 'next/navigation';
import { useTheme } from '@/contexts/ThemeContext';
import { db } from '@/app/firebase';
import { collection, getDocs, query, where, doc, writeBatch } from 'firebase/firestore';

export default function Topbar() {
  const pathname = usePathname();
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [userName, setUserName] = useState('');
  const [shopDisplay, setShopDisplay] = useState('فرع');
  const dropdownRef = useRef(null);
  const { theme, changeTheme } = useTheme();
  const [notification, setNotification] = useState({ show: false, message: '', type: 'success' });
  const notificationTimerRef = useRef(null);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [confirmMessage, setConfirmMessage] = useState('');
  const [confirmCallback, setConfirmCallback] = useState(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);

  const themeOptions = [
    { value: 'system', label: 'نظام', icon: HiOutlineComputerDesktop },
    { value: 'dark', label: 'داكن', icon: HiOutlineMoon },
    { value: 'light', label: 'فاتح', icon: HiOutlineSun },
  ];

  const readShopName = () => {
    if (typeof window === 'undefined') return 'فرع';
    const storedShop = (localStorage.getItem('shop') || '').trim();
    return storedShop || 'فرع';
  };

  // قراءة اسم المستخدم واسم الفرع من localStorage
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const syncHeaderData = () => {
      const storedUserName = localStorage.getItem('userName') || '';
      setUserName(storedUserName);
      setShopDisplay(readShopName());
    };

    syncHeaderData();
    window.addEventListener('focus', syncHeaderData);
    window.addEventListener('storage', syncHeaderData);

    return () => {
      window.removeEventListener('focus', syncHeaderData);
      window.removeEventListener('storage', syncHeaderData);
    };
  }, []);

  // إعادة مزامنة الاسم عند التنقل بين صفحات التطبيق
  useEffect(() => {
    if (typeof window === 'undefined') return;
    setShopDisplay(readShopName());
  }, [pathname]);

  // دالة لجعل أول حرف capital
  const capitalizeFirst = (str) => {
    if (!str) return '';
    return str.charAt(0).toUpperCase() + str.slice(1).toLowerCase();
  };
  // إغلاق Sidebar عند تغيير حجم الشاشة
  useEffect(() => {
    const handleResize = () => {
      if (window.innerWidth > 1024) {
        setIsSidebarOpen(false);
      }
    };

    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // تمرير حالة Sidebar للصفحة الرئيسية
  useEffect(() => {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('sidebarToggle', { detail: isSidebarOpen }));
    }
  }, [isSidebarOpen]);

  const toggleSidebar = () => {
    setIsSidebarOpen(!isSidebarOpen);
  };

  // إغلاق القائمة المنسدلة عند الضغط خارجها
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setIsDropdownOpen(false);
      }
    };

    if (isDropdownOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isDropdownOpen]);

  const handleLogout = () => {
    if (typeof window !== 'undefined') {
      localStorage.clear();
      window.location.href = '/';
    }
  };

  const handleThemeChange = (newTheme) => {
    changeTheme(newTheme);
    setIsDropdownOpen(false);
  };

  // إخفاء الإشعار تلقائياً
  useEffect(() => {
    if (notification.show) {
      if (notificationTimerRef.current) {
        clearTimeout(notificationTimerRef.current);
      }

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

  // دوال التأكيد المخصص
  const showConfirm = (message, callback) => {
    setConfirmMessage(message);
    setConfirmCallback(() => callback);
    setShowConfirmModal(true);
  };

  const getShopId = () => {
    if (typeof window === 'undefined') return '';
    return (localStorage.getItem('shop') || '').trim();
  };

  const handleConfirm = async () => {
    if (!confirmCallback) return;
    const cb = confirmCallback;
    setShowConfirmModal(false);
    setConfirmMessage('');
    setConfirmCallback(null);
    try {
      await cb();
    } catch (err) {
      console.error('Confirm action failed:', err);
      showNotification('❌ حدث خطأ أثناء تنفيذ العملية', 'error');
    }
  };

  const handleCancelConfirm = () => {
    setShowConfirmModal(false);
    setConfirmMessage('');
    setConfirmCallback(null);
  };

  const handleCloseShift = () => {
    const shopId = getShopId();
    if (!shopId) {
      showNotification('❌ يجب تسجيل الدخول أولاً', 'error');
      return;
    }

    showConfirm(
      'هل أنت متأكد من تقفيل الوردية؟\nسيتم نقل كل الفواتير من المبيعات وكل المصاريف إلى التقارير (للفرع الحالي فقط).',
      async () => {
        await processCloseShift();
      }
    );
  };

  const processCloseShift = async () => {
    const shopId = getShopId();
    if (!shopId) {
      showNotification('❌ يجب تسجيل الدخول أولاً', 'error');
      return;
    }

    setIsProcessing(true);

    try {
      // النقل بيتم على دفعات (writeBatch) — كل دفعة يا تتم كلها يا متتمش.
      // المستند بيتنسخ بنفس الـ ID، فلو حصل انقطاع وأعدت التقفيل مفيش فواتير هتتكرر.
      const moveCollection = async (fromName, toName) => {
        const snapshot = await getDocs(query(collection(db, fromName), where('shop', '==', shopId)));
        const docs = snapshot.docs;
        const CHUNK = 200; // كل مستند = عمليتين (نسخ + حذف)، والحد 500 عملية للدفعة
        for (let i = 0; i < docs.length; i += CHUNK) {
          const batch = writeBatch(db);
          for (const docSnapshot of docs.slice(i, i + CHUNK)) {
            batch.set(doc(db, toName, docSnapshot.id), { ...docSnapshot.data(), shiftClosedAt: new Date() });
            batch.delete(doc(db, fromName, docSnapshot.id));
          }
          await batch.commit();
        }
        return docs.length;
      };

      const salesCount = await moveCollection('sales', 'abodReports');
      const expensesCount = await moveCollection('expenses', 'expensesReports');

      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('shiftClosed'));
      }

      showNotification(
        `✅ تم تقفيل الوردية بنجاح\nتم نقل ${salesCount} فاتورة و ${expensesCount} مصروف إلى التقارير`,
        'success'
      );
    } catch (error) {
      console.error('Error closing shift:', error);
      showNotification('❌ حدث خطأ أثناء تقفيل الوردية', 'error');
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className={styles.topbar}>
      <div className={styles.leftSection}>
        <button 
          className={styles.burgerMenuBtn}
          onClick={toggleSidebar}
          aria-label="Toggle menu"
        >
          <div className={`${styles.burgerIcon} ${isSidebarOpen ? styles.open : ''}`}>
            <span></span>
            <span></span>
            <span></span>
          </div>
        </button>
        <div className={styles.logo}>
          <img src="/images/logo.png" alt="Logo" className={styles.logoImage} />
          <span className={styles.logoText}>{shopDisplay}</span>
        </div>
      </div>
      <div className={styles.rightSection}>
        <div className={styles.userProfileContainer} ref={dropdownRef}>
          <div 
            className={styles.userProfile}
            onClick={() => setIsDropdownOpen(!isDropdownOpen)}
          >
            <div className={styles.userAvatar}>
              <img src={`https://ui-avatars.com/api/?name=${encodeURIComponent(userName || 'User')}&background=3B82F6&color=fff`} alt="User" />
            </div>
            <div className={styles.userInfo}>
              <span className={styles.userName}>{capitalizeFirst(userName) || 'مستخدم'}</span>
              <span className={styles.userRole}>{shopDisplay}</span>
            </div>
            <IoIosArrowDown className={styles.dropdownIcon} />
          </div>
          
          {isDropdownOpen && (
            <div className={styles.dropdownMenu}>
              <div className={styles.dropdownHeader}>المظهر</div>
              {themeOptions.map((option) => {
                const Icon = option.icon;
                const isSelected = theme === option.value;
                return (
                  <button
                    key={option.value}
                    className={`${styles.dropdownItem} ${isSelected ? styles.selected : ''}`}
                    onClick={() => handleThemeChange(option.value)}
                  >
                    <Icon className={styles.themeIcon} />
                    <span>{option.label}</span>
                    {isSelected && <span className={styles.checkmark}>✓</span>}
                  </button>
                );
              })}
              <div className={styles.dropdownDivider}></div>
              <button
                className={`${styles.dropdownItem} ${styles.logoutItem}`}
                onClick={handleLogout}
              >
                <BiLogOutCircle className={styles.logoutIcon} />
                <span>تسجيل الخروج</span>
              </button>
            </div>
          )}
        </div>
        <button 
          className={styles.closeShiftBtn} 
          onClick={handleCloseShift}
          disabled={isProcessing}
        >
          <HiOutlineXCircle className={styles.closeShiftIcon} />
          <span>{isProcessing ? 'جاري المعالجة...' : 'تقفيل وردية'}</span>
        </button>
      </div>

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
              <h3 className={styles.confirmModalTitle}>تأكيد تقفيل الوردية</h3>
            </div>
            <div className={styles.confirmModalBody}>
              <p className={styles.confirmModalMessage}>{confirmMessage}</p>
            </div>
            <div className={styles.confirmModalActions}>
              <button
                className={styles.cancelBtn}
                onClick={handleCancelConfirm}
                disabled={isProcessing}
              >
                إلغاء
              </button>
              <button
                type="button"
                className={styles.confirmBtn}
                onClick={() => void handleConfirm()}
                disabled={isProcessing}
              >
                {isProcessing ? 'جاري المعالجة...' : 'تأكيد'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

