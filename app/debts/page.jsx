'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  query,
  Timestamp,
  updateDoc,
  where
} from 'firebase/firestore';
import {
  HiOutlineBanknotes,
  HiOutlineCamera,
  HiOutlineCurrencyDollar,
  HiOutlineFolderOpen,
  HiOutlinePlus,
  HiOutlinePencil,
  HiOutlineTrash,
  HiXMark
} from 'react-icons/hi2';
import { HiOutlineSearch } from 'react-icons/hi';
import { db } from '@/app/firebase';
import Topbar from '@/components/Dashboard/Topbar';
import Sidebar from '@/components/Dashboard/Sidebar';
import ForbiddenAccess from '@/components/ForbiddenAccess';
import useClientRole from '@/hooks/useClientRole';
import useRoutePermission from '@/hooks/useRoutePermission';
import styles from './styles.module.css';

const DEBT_TYPES = {
  creditor: 'لنا',
  debtor: 'علينا'
};

const normalizeDebtType = (type) => (type === 'debtor' ? 'debtor' : 'creditor');

// أثر إنشاء/تعديل أصل الدين على الخزنة:
// - لنا (creditor): الخزنة تقل
// - علينا (debtor): الخزنة تزيد
const getDebtCreateTreasuryImpact = (type, amount) => {
  const normalizedAmount = Number(amount) || 0;
  if (!normalizedAmount) return 0;
  return normalizeDebtType(type) === 'debtor' ? normalizedAmount : -normalizedAmount;
};

// أثر سداد الدين على الخزنة (عكس أثر إنشاء الدين):
// - سداد لنا (creditor): الخزنة تزيد
// - سداد علينا (debtor): الخزنة تقل
const getDebtPaymentTreasuryImpact = (type, amount) => {
  return -getDebtCreateTreasuryImpact(type, amount);
};

const getTreasuryTypeByDelta = (delta) => {
  if (delta > 0) return 'deposit';
  if (delta < 0) return 'withdrawal';
  return null;
};

export default function DebtsPage() {
  const [debts, setDebts] = useState([]);
  const [debtPayments, setDebtPayments] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSavingDebt, setIsSavingDebt] = useState(false);
  const [isSavingPayment, setIsSavingPayment] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [editingDebt, setEditingDebt] = useState(null);
  const [showDebtModal, setShowDebtModal] = useState(false);

  const [debtType, setDebtType] = useState('creditor');
  const [personName, setPersonName] = useState('');
  const [phone, setPhone] = useState('');
  const [debtAmount, setDebtAmount] = useState('');
  const [debtNote, setDebtNote] = useState('');
  const [debtImageFile, setDebtImageFile] = useState(null);
  const [debtImagePreview, setDebtImagePreview] = useState('');

  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [activeDebtForPayment, setActiveDebtForPayment] = useState(null);
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentDate, setPaymentDate] = useState('');
  const [paymentNote, setPaymentNote] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [walletNumber, setWalletNumber] = useState('');
  const [walletNumbers, setWalletNumbers] = useState([]);

  const [showPaymentReportsModal, setShowPaymentReportsModal] = useState(false);
  const [activeDebtForReports, setActiveDebtForReports] = useState(null);

  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [confirmMessage, setConfirmMessage] = useState('');
  const [confirmCallback, setConfirmCallback] = useState(null);
  const [previewImageUrl, setPreviewImageUrl] = useState('');

  const [notification, setNotification] = useState({ show: false, message: '', type: 'success' });
  const notificationTimerRef = useRef(null);
  const galleryInputRef = useRef(null);
  const cameraInputRef = useRef(null);

  const shop = typeof window !== 'undefined' ? localStorage.getItem('shop') : '';
  const { isRoleReady } = useClientRole();
  const allowed = useRoutePermission('/debts');

  const logTreasuryTransaction = async ({
    treasuryType,
    amount,
    description,
    debtId = '',
    debtPaymentId = '',
    personName = '',
    transactionDate
  }) => {
    const normalizedAmount = Number(amount) || 0;
    if (!shop || !treasuryType || normalizedAmount <= 0) return;

    await addDoc(collection(db, 'treasury'), {
      shop,
      type: treasuryType,
      amount: normalizedAmount,
      description,
      debtId,
      debtPaymentId,
      personName,
      source: 'debt',
      date: Timestamp.fromDate(transactionDate || new Date()),
      createdAt: new Date()
    });
  };

  const fetchDebts = async () => {
    if (!shop) return;
    const q = query(collection(db, 'abodDebts'), where('shop', '==', shop));
    const snapshot = await getDocs(q);
    const list = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
    list.sort((a, b) => {
      const dateA = a.createdAt?.toDate ? a.createdAt.toDate() : new Date(a.createdAt || 0);
      const dateB = b.createdAt?.toDate ? b.createdAt.toDate() : new Date(b.createdAt || 0);
      return dateB - dateA;
    });
    setDebts(list);
  };

  const fetchDebtPayments = async () => {
    if (!shop) return;
    const q = query(collection(db, 'debtPayments'), where('shop', '==', shop));
    const snapshot = await getDocs(q);
    const list = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
    list.sort((a, b) => {
      const dateA = a.paymentDate?.toDate ? a.paymentDate.toDate() : new Date(a.paymentDate || 0);
      const dateB = b.paymentDate?.toDate ? b.paymentDate.toDate() : new Date(b.paymentDate || 0);
      return dateB - dateA;
    });
    setDebtPayments(list);
  };

  const fetchWalletNumbers = async () => {
    if (!shop) {
      setWalletNumbers([]);
      return;
    }

    try {
      const numbersQuery = query(collection(db, 'numbers'), where('shop', '==', shop));
      const snapshot = await getDocs(numbersQuery);
      const uniquePhones = Array.from(
        new Set(
          snapshot.docs
            .map((item) => String(item.data()?.phone || '').trim())
            .filter((value) => value.length > 0)
        )
      );
      setWalletNumbers(uniquePhones);
    } catch (error) {
      console.error('Error fetching wallet numbers:', error);
      setWalletNumbers([]);
      showNotification('❌ حدث خطأ أثناء تحميل أرقام المحافظ', 'error');
    }
  };

  const loadAllData = async () => {
    setIsLoading(true);
    try {
      await Promise.all([fetchDebts(), fetchDebtPayments()]);
    } catch (error) {
      console.error('Error loading debts data:', error);
      showNotification('❌ حدث خطأ أثناء تحميل بيانات الديون', 'error');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (shop) {
      loadAllData();
    } else {
      setIsLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shop]);

  useEffect(() => {
    if (notification.show) {
      if (notificationTimerRef.current) {
        clearTimeout(notificationTimerRef.current);
      }

      notificationTimerRef.current = setTimeout(() => {
        setNotification({ show: false, message: '', type: 'success' });
        notificationTimerRef.current = null;
      }, 1800);
    }

    return () => {
      if (notificationTimerRef.current) {
        clearTimeout(notificationTimerRef.current);
        notificationTimerRef.current = null;
      }
    };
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

  const closeConfirm = () => {
    setShowConfirmModal(false);
    setConfirmMessage('');
    setConfirmCallback(null);
  };

  const closeImagePreview = () => {
    setPreviewImageUrl('');
  };

  const handleConfirmAction = () => {
    if (confirmCallback) {
      confirmCallback();
    }
    closeConfirm();
  };

  const paymentTotalsByDebt = useMemo(() => {
    const map = {};
    debtPayments.forEach((payment) => {
      if (!payment.debtId) return;
      map[payment.debtId] = (map[payment.debtId] || 0) + (Number(payment.amount) || 0);
    });
    return map;
  }, [debtPayments]);

  const debtsWithBalances = useMemo(() => {
    return debts.map((debt) => {
      const totalPaid = paymentTotalsByDebt[debt.id] || 0;
      const amount = Number(debt.amount) || 0;
      const remaining = Math.max(0, amount - totalPaid);
      return { ...debt, totalPaid, remaining };
    });
  }, [debts, paymentTotalsByDebt]);

  const stats = useMemo(() => {
    return debtsWithBalances.reduce(
      (acc, debt) => {
        if (debt.type === 'creditor') {
          acc.totalForUs += debt.remaining;
        } else {
          acc.totalOnUs += debt.remaining;
        }
        return acc;
      },
      { totalForUs: 0, totalOnUs: 0 }
    );
  }, [debtsWithBalances]);

  const filteredDebts = useMemo(() => {
    const lowered = searchQuery.trim().toLowerCase();
    return debtsWithBalances.filter((debt) => {
      const typeMatch = typeFilter === 'all' || debt.type === typeFilter;
      const searchMatch =
        !lowered ||
        debt.personName?.toLowerCase().includes(lowered) ||
        debt.phone?.toLowerCase().includes(lowered);
      return typeMatch && searchMatch;
    });
  }, [debtsWithBalances, searchQuery, typeFilter]);

  const debtPaymentsForActiveDebt = useMemo(() => {
    if (!activeDebtForReports) return [];
    return debtPayments.filter((payment) => payment.debtId === activeDebtForReports.id);
  }, [debtPayments, activeDebtForReports]);

  const formatNumber = (num) =>
    new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(num || 0);

  const formatDate = (date) => {
    if (!date) return 'غير متوفر';
    try {
      const value = date?.toDate ? date.toDate() : new Date(date);
      return value.toLocaleString('ar-EG');
    } catch (error) {
      return 'غير متوفر';
    }
  };

  const resetDebtForm = () => {
    setEditingDebt(null);
    setDebtType('creditor');
    setPersonName('');
    setPhone('');
    setDebtAmount('');
    setDebtNote('');
    setDebtImageFile(null);
    setDebtImagePreview('');
  };

  const closeDebtModal = () => {
    setShowDebtModal(false);
    resetDebtForm();
  };

  const openCreateDebtModal = () => {
    resetDebtForm();
    setShowDebtModal(true);
  };

  const handleStartEditDebt = (debt) => {
    setEditingDebt(debt);
    setDebtType(debt.type || 'creditor');
    setPersonName(debt.personName || '');
    setPhone(debt.phone || '');
    setDebtAmount((debt.amount || '').toString());
    setDebtNote(debt.note || '');
    setDebtImageFile(null);
    setDebtImagePreview(debt.imageUrl || '');
    setShowDebtModal(true);
  };

  const handleImageChange = (event) => {
    const file = event.target.files?.[0] || null;
    if (!file) {
      setDebtImageFile(null);
      setDebtImagePreview(editingDebt?.imageUrl || '');
      return;
    }

    if (!file.type?.startsWith('image/')) {
      showNotification('❌ الملف المختار ليس صورة', 'error');
      event.target.value = '';
      return;
    }

    setDebtImageFile(file);
    setDebtImagePreview(URL.createObjectURL(file));
  };

  const uploadDebtImageToCloudinary = async (file) => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('upload_preset', 'cashat_abod');

    const response = await fetch('https://api.cloudinary.com/v1_1/drtdv4iyr/image/upload', {
      method: 'POST',
      body: formData
    });

    const data = await response.json();
    if (!response.ok || !data?.secure_url || !data?.public_id) {
      throw new Error(data?.error?.message || 'Failed to upload image');
    }

    return {
      imageUrl: data.secure_url,
      imagePublicId: data.public_id
    };
  };

  const validateDebtForm = () => {
    const amount = parseFloat(debtAmount);
    if (!personName.trim()) {
      showNotification('يرجى إدخال اسم الشخص', 'error');
      return null;
    }
    if (!amount || amount <= 0) {
      showNotification('يرجى إدخال قيمة دين صحيحة', 'error');
      return null;
    }
    return amount;
  };

  const handleCreateDebt = async (event) => {
    event.preventDefault();
    if (!shop) {
      showNotification('يجب تسجيل الدخول أولاً', 'error');
      return;
    }
    const amount = validateDebtForm();
    if (!amount) return;

    setIsSavingDebt(true);
    try {
      let imageUrl = '';
      let imagePublicId = '';
      if (debtImageFile) {
        const uploadResult = await uploadDebtImageToCloudinary(debtImageFile);
        imageUrl = uploadResult.imageUrl;
        imagePublicId = uploadResult.imagePublicId;
      }

      const createdDebtRef = await addDoc(collection(db, 'abodDebts'), {
        shop,
        type: debtType,
        personName: personName.trim(),
        phone: phone.trim(),
        amount,
        note: debtNote.trim(),
        imageUrl,
        imagePublicId,
        createdAt: Timestamp.fromDate(new Date()),
        updatedAt: Timestamp.fromDate(new Date())
      });

      const createImpact = getDebtCreateTreasuryImpact(debtType, amount);
      const createTreasuryType = getTreasuryTypeByDelta(createImpact);
      await logTreasuryTransaction({
        treasuryType: createTreasuryType,
        amount: Math.abs(createImpact),
        description: `Debt create ${debtType} - ${personName.trim()}`,
        debtId: createdDebtRef.id,
        personName: personName.trim(),
        transactionDate: new Date()
      });
      showNotification('✅ تم إضافة الدين بنجاح');
      closeDebtModal();
      await fetchDebts();
    } catch (error) {
      console.error('Error creating debt:', error);
      showNotification('❌ حدث خطأ أثناء إضافة الدين أو رفع الصورة', 'error');
    } finally {
      setIsSavingDebt(false);
    }
  };

  const handleUpdateDebt = async (event) => {
    event.preventDefault();
    if (!editingDebt) return;
    const amount = validateDebtForm();
    if (!amount) return;

    setIsSavingDebt(true);
    try {
      let imageUrl = editingDebt?.imageUrl || '';
      let imagePublicId = editingDebt?.imagePublicId || '';
      if (debtImageFile) {
        const uploadResult = await uploadDebtImageToCloudinary(debtImageFile);
        imageUrl = uploadResult.imageUrl;
        imagePublicId = uploadResult.imagePublicId;
      }

      await updateDoc(doc(db, 'abodDebts', editingDebt.id), {
        type: debtType,
        personName: personName.trim(),
        phone: phone.trim(),
        amount,
        note: debtNote.trim(),
        imageUrl,
        imagePublicId,
        updatedAt: Timestamp.fromDate(new Date())
      });

      const oldImpact = getDebtCreateTreasuryImpact(editingDebt.type, editingDebt.amount);
      const newImpact = getDebtCreateTreasuryImpact(debtType, amount);
      const impactDelta = newImpact - oldImpact;
      const deltaTreasuryType = getTreasuryTypeByDelta(impactDelta);
      if (deltaTreasuryType) {
        await logTreasuryTransaction({
          treasuryType: deltaTreasuryType,
          amount: Math.abs(impactDelta),
          description: `Debt update delta ${editingDebt.type || 'creditor'}->${debtType} - ${personName.trim()}`,
          debtId: editingDebt.id,
          personName: personName.trim(),
          transactionDate: new Date()
        });
      }

      showNotification('✅ تم تحديث الدين بنجاح');
      closeDebtModal();
      await fetchDebts();
    } catch (error) {
      console.error('Error updating debt:', error);
      showNotification('❌ حدث خطأ أثناء تحديث الدين أو رفع الصورة', 'error');
    } finally {
      setIsSavingDebt(false);
    }
  };

  const handleDeleteDebt = (debt) => {
    showConfirm(`هل تريد حذف الدين الخاص بـ "${debt.personName}"؟ سيتم حذف كل سجلات السداد المرتبطة به.`, async () => {
      try {
        if (debt.imagePublicId) {
          try {
            const deleteImageResponse = await fetch('/api/cloudinary/delete', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json'
              },
              body: JSON.stringify({ publicId: debt.imagePublicId })
            });

            if (!deleteImageResponse.ok) {
              showNotification('⚠️ تم حذف الدين لكن حدث خطأ أثناء حذف الصورة من Cloudinary', 'error');
            }
          } catch (cloudinaryError) {
            console.error('Error deleting image from Cloudinary:', cloudinaryError);
            showNotification('⚠️ تم حذف الدين لكن حدث خطأ أثناء حذف الصورة من Cloudinary', 'error');
          }
        }

        const relatedPayments = debtPayments.filter((payment) => payment.debtId === debt.id);
        const deleteDebtImpact = getDebtCreateTreasuryImpact(debt.type, debt.amount);
        const deleteDebtTreasuryType = getTreasuryTypeByDelta(-deleteDebtImpact);

        if (deleteDebtTreasuryType) {
          await logTreasuryTransaction({
            treasuryType: deleteDebtTreasuryType,
            amount: Math.abs(deleteDebtImpact),
            description: `Debt delete revert ${debt.type || 'creditor'} - ${debt.personName || ''}`,
            debtId: debt.id,
            personName: debt.personName || '',
            transactionDate: new Date()
          });
        }

        const relatedPaymentReverts = relatedPayments
          .map((payment) => {
            const paymentDebtType = payment.debtType || debt.type;
            const paymentImpact = getDebtPaymentTreasuryImpact(paymentDebtType, payment.amount);
            const revertType = getTreasuryTypeByDelta(-paymentImpact);
            if (!revertType) return null;
            return logTreasuryTransaction({
              treasuryType: revertType,
              amount: Math.abs(paymentImpact),
              description: `Debt payment delete revert (debt removed) ${paymentDebtType || 'creditor'} - ${debt.personName || ''}`,
              debtId: debt.id,
              debtPaymentId: payment.id,
              personName: debt.personName || '',
              transactionDate: new Date()
            });
          })
          .filter(Boolean);

        if (relatedPaymentReverts.length > 0) {
          await Promise.all(relatedPaymentReverts);
        }

        await Promise.all(relatedPayments.map((payment) => deleteDoc(doc(db, 'debtPayments', payment.id))));
        await deleteDoc(doc(db, 'abodDebts', debt.id));
        showNotification('✅ تم حذف الدين وسجلات السداد المرتبطة بنجاح');
        await Promise.all([fetchDebts(), fetchDebtPayments()]);
      } catch (error) {
        console.error('Error deleting debt:', error);
        showNotification('❌ حدث خطأ أثناء حذف الدين', 'error');
      }
    });
  };

  const openPaymentModal = (debt) => {
    setActiveDebtForPayment(debt);
    setPaymentAmount('');
    setPaymentNote('');
    setPaymentMethod('cash');
    setWalletNumber('');
    fetchWalletNumbers();
    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    setPaymentDate(`${yyyy}-${mm}-${dd}`);
    setShowPaymentModal(true);
  };

  const closePaymentModal = () => {
    setShowPaymentModal(false);
    setActiveDebtForPayment(null);
    setPaymentAmount('');
    setPaymentDate('');
    setPaymentNote('');
    setPaymentMethod('cash');
    setWalletNumber('');
    setWalletNumbers([]);
  };

  const handleSavePayment = async (event) => {
    event.preventDefault();
    if (!activeDebtForPayment) return;

    const amount = parseFloat(paymentAmount);
    if (!amount || amount <= 0) {
      showNotification('يرجى إدخال مبلغ سداد صحيح', 'error');
      return;
    }
    if (!paymentDate) {
      showNotification('يرجى اختيار تاريخ السداد', 'error');
      return;
    }
    if (amount > activeDebtForPayment.remaining) {
      showNotification(`❌ مبلغ السداد أكبر من الرصيد المتبقي (${formatNumber(activeDebtForPayment.remaining)} ج.م)`, 'error');
      return;
    }
    const normalizedWalletNumber = walletNumber.trim();
    if (paymentMethod === 'wallet' && !normalizedWalletNumber) {
      showNotification('يرجى اختيار أو كتابة رقم المحفظة', 'error');
      return;
    }

    setIsSavingPayment(true);
    try {
      const paymentDocRef = await addDoc(collection(db, 'debtPayments'), {
        shop,
        debtId: activeDebtForPayment.id,
        amount,
        paymentDate: Timestamp.fromDate(new Date(paymentDate)),
        note: paymentNote.trim(),
        paymentMethod,
        walletNumber: paymentMethod === 'wallet' ? normalizedWalletNumber : '',
        debtType: activeDebtForPayment.type || 'creditor',
        debtPersonName: activeDebtForPayment.personName || '',
        createdAt: Timestamp.fromDate(new Date())
      });

      const paymentImpact = getDebtPaymentTreasuryImpact(activeDebtForPayment.type, amount);
      const paymentTreasuryType = getTreasuryTypeByDelta(paymentImpact);
      await logTreasuryTransaction({
        treasuryType: paymentTreasuryType,
        amount: Math.abs(paymentImpact),
        description: `Debt payment create ${activeDebtForPayment.type || 'creditor'} - ${activeDebtForPayment.personName || ''}`,
        debtId: activeDebtForPayment.id,
        debtPaymentId: paymentDocRef.id,
        personName: activeDebtForPayment.personName || '',
        transactionDate: new Date(paymentDate)
      });

      showNotification('✅ تم تسجيل السداد بنجاح');
      closePaymentModal();
      await fetchDebtPayments();
    } catch (error) {
      console.error('Error saving debt payment:', error);
      showNotification('❌ حدث خطأ أثناء تسجيل السداد', 'error');
    } finally {
      setIsSavingPayment(false);
    }
  };

  const openPaymentReports = (debt) => {
    setActiveDebtForReports(debt);
    setShowPaymentReportsModal(true);
  };

  const closePaymentReports = () => {
    setShowPaymentReportsModal(false);
    setActiveDebtForReports(null);
  };

  const handleDeletePaymentReport = (payment) => {
    showConfirm('هل تريد حذف تقرير السداد هذا؟ سيتم رجوع الرصيد تلقائياً.', async () => {
      try {
        const debtForPayment = debts.find((debt) => debt.id === payment.debtId);
        const debtTypeForPayment = payment.debtType || debtForPayment?.type || 'creditor';
        const personNameForPayment = payment.debtPersonName || debtForPayment?.personName || '';

        const paymentImpact = getDebtPaymentTreasuryImpact(debtTypeForPayment, payment.amount);
        const revertTreasuryType = getTreasuryTypeByDelta(-paymentImpact);
        if (revertTreasuryType) {
          await logTreasuryTransaction({
            treasuryType: revertTreasuryType,
            amount: Math.abs(paymentImpact),
            description: `Debt payment delete revert ${debtTypeForPayment} - ${personNameForPayment}`,
            debtId: payment.debtId || '',
            debtPaymentId: payment.id,
            personName: personNameForPayment,
            transactionDate: new Date()
          });
        }

        await deleteDoc(doc(db, 'debtPayments', payment.id));
        showNotification('✅ تم حذف تقرير السداد بنجاح');
        await fetchDebtPayments();
      } catch (error) {
        console.error('Error deleting debt payment report:', error);
        showNotification('❌ حدث خطأ أثناء حذف تقرير السداد', 'error');
      }
    });
  };

  if (!isRoleReady) {
    return null;
  }

  if (!allowed) {
    return <ForbiddenAccess />;
  }

  if (isLoading) {
    return (
      <div className={styles.container}>
        <Topbar />
        <div className={styles.content}>
          <Sidebar />
          <main className={styles.main}>
            <div className={styles.loading}>جاري تحميل صفحة الديون...</div>
          </main>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.container}>
      <Topbar />
      <div className={styles.content}>
        <Sidebar />
        <main className={styles.main}>
          <div className={styles.header}>
            <h1 className={styles.pageTitle}>الديون</h1>
            <button className={styles.addDebtBtn} onClick={openCreateDebtModal}>
              <HiOutlinePlus />
              إضافة دين جديد
            </button>
          </div>

          <div className={styles.statsGrid}>
            <div className={styles.statCard}>
              <p className={styles.statLabel}>إجمالي الديون اللي عليا</p>
              <p className={styles.statValueNegative}>{formatNumber(stats.totalOnUs)} ج.م</p>
            </div>
            <div className={styles.statCard}>
              <p className={styles.statLabel}>إجمالي الديون اللي ليا</p>
              <p className={styles.statValuePositive}>{formatNumber(stats.totalForUs)} ج.م</p>
            </div>
          </div>

          <section className={styles.tableCard}>
            <div className={styles.toolsRow}>
              <div className={styles.searchSection}>
                <HiOutlineSearch className={styles.searchIcon} />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className={styles.searchInput}
                  placeholder="ابحث بالاسم أو رقم الموبايل"
                />
              </div>

              <div className={styles.toggleGroup}>
                <button
                  className={`${styles.toggleBtn} ${typeFilter === 'all' ? styles.toggleBtnActive : ''}`}
                  onClick={() => setTypeFilter('all')}
                >
                  الكل
                </button>
                <button
                  className={`${styles.toggleBtn} ${typeFilter === 'creditor' ? styles.toggleBtnActive : ''}`}
                  onClick={() => setTypeFilter('creditor')}
                >
                  ديون ليا
                </button>
                <button
                  className={`${styles.toggleBtn} ${typeFilter === 'debtor' ? styles.toggleBtnActive : ''}`}
                  onClick={() => setTypeFilter('debtor')}
                >
                  ديون عليا
                </button>
              </div>
            </div>

            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>الصورة</th>
                    <th>النوع</th>
                    <th>الاسم</th>
                    <th>الموبايل</th>
                    <th>قيمة الدين</th>
                    <th>المسدّد</th>
                    <th>المتبقي</th>
                    <th>الإجراءات</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredDebts.length === 0 ? (
                    <tr>
                      <td colSpan="8" className={styles.emptyRow}>
                        لا توجد ديون مطابقة للفلترة الحالية
                      </td>
                    </tr>
                  ) : (
                    filteredDebts.map((debt) => (
                      <tr key={debt.id}>
                        <td>
                          {debt.imageUrl ? (
                            <button
                              type="button"
                              className={styles.debtImageBtn}
                              onClick={() => setPreviewImageUrl(debt.imageUrl)}
                              title="عرض الصورة"
                            >
                              <img src={debt.imageUrl} alt="Debt" className={styles.debtImageThumb} />
                            </button>
                          ) : (
                            <div className={styles.debtImageEmpty}>-</div>
                          )}
                        </td>
                        <td>{DEBT_TYPES[debt.type] || debt.type}</td>
                        <td>{debt.personName || 'غير متوفر'}</td>
                        <td>{debt.phone || '-'}</td>
                        <td>{formatNumber(debt.amount)} ج.م</td>
                        <td className={styles.paidValue}>{formatNumber(debt.totalPaid)} ج.م</td>
                        <td className={debt.remaining === 0 ? styles.remainingZero : styles.remainingActive}>
                          {formatNumber(debt.remaining)} ج.م
                        </td>
                        <td>
                          <div className={styles.actions}>
                            <button className={styles.iconBtn} onClick={() => handleStartEditDebt(debt)} title="تعديل">
                              <HiOutlinePencil />
                            </button>
                            <button className={styles.paymentBtn} onClick={() => openPaymentModal(debt)} title="سداد" disabled={debt.remaining === 0}>
                              <HiOutlineCurrencyDollar />
                            </button>
                            <button className={styles.reportBtn} onClick={() => openPaymentReports(debt)} title="تقارير السداد">
                              <HiOutlineBanknotes />
                            </button>
                            <button className={styles.deleteBtn} onClick={() => handleDeleteDebt(debt)} title="حذف">
                              <HiOutlineTrash />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </main>
      </div>

      {showDebtModal && (
        <div className={styles.modalOverlay} onClick={closeDebtModal}>
          <div className={styles.modalContent} onClick={(e) => e.stopPropagation()}>
            <div className={styles.modalHeader}>
              <h3>{editingDebt ? 'تعديل الدين' : 'إضافة دين جديد'}</h3>
              <button className={styles.closeModalBtn} onClick={closeDebtModal}>
                <HiXMark />
              </button>
            </div>

            <form onSubmit={editingDebt ? handleUpdateDebt : handleCreateDebt} className={styles.form}>
              <div className={styles.uploadCardsRow}>
                <button
                  type="button"
                  className={styles.uploadCard}
                  onClick={() => galleryInputRef.current?.click()}
                >
                  <HiOutlineFolderOpen className={styles.uploadCardIcon} />
                  <span className={styles.uploadCardTitle}>اختيار صورة</span>
                  <span className={styles.uploadCardHint}>من الملفات</span>
                </button>

                <button
                  type="button"
                  className={styles.uploadCard}
                  onClick={() => cameraInputRef.current?.click()}
                >
                  <HiOutlineCamera className={styles.uploadCardIcon} />
                  <span className={styles.uploadCardTitle}>فتح الكاميرا</span>
                  <span className={styles.uploadCardHint}>تصوير مباشر</span>
                </button>
              </div>

              <input
                ref={galleryInputRef}
                type="file"
                accept="image/*"
                className={styles.hiddenFileInput}
                onChange={handleImageChange}
              />
              <input
                ref={cameraInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                className={styles.hiddenFileInput}
                onChange={handleImageChange}
              />

              {debtImagePreview ? (
                <div className={styles.imagePreviewBlock}>
                  <label className={styles.label}>معاينة الصورة</label>
                  <img src={debtImagePreview} alt="Debt preview" className={styles.imagePreview} />
                </div>
              ) : null}

              <div className={styles.fieldGroup}>
                <label className={styles.label}>نوع الدين *</label>
                <select className={styles.input} value={debtType} onChange={(e) => setDebtType(e.target.value)}>
                  <option value="creditor">لنا</option>
                  <option value="debtor">علينا</option>
                </select>
              </div>

              <div className={styles.fieldGroup}>
                <label className={styles.label}>اسم الشخص *</label>
                <input
                  type="text"
                  className={styles.input}
                  value={personName}
                  onChange={(e) => setPersonName(e.target.value)}
                  placeholder="اكتب اسم الشخص"
                  required
                />
              </div>

              <div className={styles.fieldGroup}>
                <label className={styles.label}>رقم الموبايل (اختياري)</label>
                <input
                  type="text"
                  className={styles.input}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="01xxxxxxxxx"
                />
              </div>

              <div className={styles.fieldGroup}>
                <label className={styles.label}>قيمة الدين *</label>
                <input
                  type="number"
                  className={styles.input}
                  value={debtAmount}
                  onChange={(e) => setDebtAmount(e.target.value)}
                  placeholder="0.00"
                  min="0.01"
                  step="0.01"
                  required
                />
              </div>

              <div className={styles.fieldGroup}>
                <label className={styles.label}>ملاحظة (اختياري)</label>
                <textarea
                  className={styles.textarea}
                  value={debtNote}
                  onChange={(e) => setDebtNote(e.target.value)}
                  placeholder="أي تفاصيل إضافية"
                  rows="3"
                />
              </div>

              <div className={styles.submitSection}>
                <button type="button" className={styles.cancelBtn} onClick={closeDebtModal} disabled={isSavingDebt}>
                  إلغاء
                </button>
                <button type="submit" className={styles.submitBtn} disabled={isSavingDebt}>
                  {isSavingDebt ? 'جاري الحفظ...' : editingDebt ? 'تحديث الدين' : 'إضافة الدين'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showPaymentModal && activeDebtForPayment && (
        <div className={styles.modalOverlay} onClick={closePaymentModal}>
          <div className={styles.modalContent} onClick={(e) => e.stopPropagation()}>
            <div className={styles.modalHeader}>
              <h3>تسجيل سداد</h3>
              <button className={styles.closeModalBtn} onClick={closePaymentModal}>
                <HiXMark />
              </button>
            </div>

            <form onSubmit={handleSavePayment} className={styles.form}>
              <div className={styles.fieldGroup}>
                <label className={styles.label}>الاسم</label>
                <input className={styles.input} value={activeDebtForPayment.personName || ''} disabled />
              </div>
              <div className={styles.fieldGroup}>
                <label className={styles.label}>المتبقي الحالي</label>
                <input className={styles.input} value={`${formatNumber(activeDebtForPayment.remaining)} ج.م`} disabled />
              </div>
              <div className={styles.fieldGroup}>
                <label className={styles.label}>مبلغ السداد *</label>
                <input
                  type="number"
                  className={styles.input}
                  value={paymentAmount}
                  onChange={(e) => setPaymentAmount(e.target.value)}
                  min="0.01"
                  max={activeDebtForPayment.remaining}
                  step="0.01"
                  required
                  autoFocus
                />
              </div>
              <div className={styles.fieldGroup}>
                <label className={styles.label}>تاريخ السداد *</label>
                <input
                  type="date"
                  className={styles.input}
                  value={paymentDate}
                  onChange={(e) => setPaymentDate(e.target.value)}
                  required
                />
              </div>
              <div className={styles.fieldGroup}>
                <label className={styles.label}>طريقة السداد *</label>
                <div className={styles.paymentMethodGroup}>
                  <label className={styles.paymentMethodOption}>
                    <input
                      type="radio"
                      name="paymentMethod"
                      value="cash"
                      checked={paymentMethod === 'cash'}
                      onChange={(e) => setPaymentMethod(e.target.value)}
                    />
                    نقدي
                  </label>
                  <label className={styles.paymentMethodOption}>
                    <input
                      type="radio"
                      name="paymentMethod"
                      value="wallet"
                      checked={paymentMethod === 'wallet'}
                      onChange={(e) => setPaymentMethod(e.target.value)}
                    />
                    محفظة
                  </label>
                </div>
              </div>
              {paymentMethod === 'wallet' && (
                <div className={styles.fieldGroup}>
                  <label className={styles.label}>رقم المحفظة *</label>
                  <input
                    type="text"
                    className={styles.input}
                    value={walletNumber}
                    onChange={(e) => setWalletNumber(e.target.value)}
                    placeholder="اختر أو اكتب رقم المحفظة"
                    list="wallet-numbers-list"
                    required
                  />
                  <datalist id="wallet-numbers-list">
                    {walletNumbers.map((number) => (
                      <option key={number} value={number} />
                    ))}
                  </datalist>
                </div>
              )}
              <div className={styles.fieldGroup}>
                <label className={styles.label}>ملاحظة (اختياري)</label>
                <textarea
                  className={styles.textarea}
                  rows="3"
                  value={paymentNote}
                  onChange={(e) => setPaymentNote(e.target.value)}
                />
              </div>
              <div className={styles.submitSection}>
                <button type="button" className={styles.cancelBtn} onClick={closePaymentModal} disabled={isSavingPayment}>
                  إلغاء
                </button>
                <button type="submit" className={styles.submitBtn} disabled={isSavingPayment}>
                  {isSavingPayment ? 'جاري الحفظ...' : 'تأكيد السداد'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showPaymentReportsModal && activeDebtForReports && (
        <div className={styles.modalOverlay} onClick={closePaymentReports}>
          <div className={`${styles.modalContent} ${styles.reportsModal}`} onClick={(e) => e.stopPropagation()}>
            <div className={styles.modalHeader}>
              <h3>تقارير السداد - {activeDebtForReports.personName}</h3>
              <button className={styles.closeModalBtn} onClick={closePaymentReports}>
                <HiXMark />
              </button>
            </div>
            {debtPaymentsForActiveDebt.length === 0 ? (
              <div className={styles.emptyState}>لا توجد سجلات سداد لهذا الدين</div>
            ) : (
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th>المبلغ</th>
                      <th>التاريخ</th>
                      <th>طريقة السداد</th>
                      <th>رقم المحفظة</th>
                      <th>ملاحظة</th>
                      <th>الإجراء</th>
                    </tr>
                  </thead>
                  <tbody>
                    {debtPaymentsForActiveDebt.map((payment) => (
                      <tr key={payment.id}>
                        <td className={styles.paidValue}>{formatNumber(payment.amount)} ج.م</td>
                        <td>{formatDate(payment.paymentDate)}</td>
                        <td>{payment.paymentMethod === 'wallet' ? 'محفظة' : 'نقدي'}</td>
                        <td>{payment.paymentMethod === 'wallet' ? payment.walletNumber || '-' : '-'}</td>
                        <td>{payment.note || '-'}</td>
                        <td>
                          <button className={styles.deleteBtn} onClick={() => handleDeletePaymentReport(payment)}>
                            <HiOutlineTrash />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {showConfirmModal && (
        <div className={styles.modalOverlay} onClick={closeConfirm}>
          <div className={styles.confirmModalContent} onClick={(e) => e.stopPropagation()}>
            <h3 className={styles.confirmTitle}>تأكيد العملية</h3>
            <p className={styles.confirmMessage}>{confirmMessage}</p>
            <div className={styles.confirmActions}>
              <button className={styles.cancelBtn} onClick={closeConfirm}>
                إلغاء
              </button>
              <button className={styles.confirmBtn} onClick={handleConfirmAction}>
                تأكيد
              </button>
            </div>
          </div>
        </div>
      )}

      {previewImageUrl && (
        <div className={styles.imagePreviewOverlay} onClick={closeImagePreview}>
          <img
            src={previewImageUrl}
            alt="Debt full preview"
            className={styles.imagePreviewModalImage}
            onClick={(e) => e.stopPropagation()}
          />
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
