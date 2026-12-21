'use client';
import { useState, useEffect, useMemo, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { db } from '@/app/firebase';
import { collection, getDocs, query, where, doc, getDoc, runTransaction, Timestamp } from 'firebase/firestore';
import { roundMoney } from '@/lib/money';
import { getCounterBase, reserveInTransaction } from '@/lib/shopCounters';
import { HiOutlineSearch, HiOutlinePlus, HiOutlineMinus, HiOutlineTrash, HiDotsVertical, HiOutlineEye, HiOutlineEyeOff } from 'react-icons/hi';
import { HiOutlineShoppingCart } from 'react-icons/hi2';
import { HiOutlineCube } from 'react-icons/hi';
import styles from './Cart.module.css';
import { verifyProfitRevealPassword } from '@/lib/profitRevealHash';

export default function Cart({ onInvoiceSaved }) {
  const router = useRouter();
  const [products, setProducts] = useState([]);
  const [filteredProducts, setFilteredProducts] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [cartItems, setCartItems] = useState([]);
  const [showDiscountModal, setShowDiscountModal] = useState(false);
  /** قيم الخصم كما يكتبها المستخدم في نافذة الخصم (نص حر؛ التحقق عند blur أو الإغلاق) */
  const [discountDrafts, setDiscountDrafts] = useState({});
  const [showInvoiceModal, setShowInvoiceModal] = useState(false);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [walletNumber, setWalletNumber] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [paidAmount, setPaidAmount] = useState('');
  const [profitRevealHashHex, setProfitRevealHashHex] = useState('');
  const [profitRevealVisible, setProfitRevealVisible] = useState(false);
  const [profitPwdModalOpen, setProfitPwdModalOpen] = useState(false);
  const [profitPwdInput, setProfitPwdInput] = useState('');
  const [walletNumbers, setWalletNumbers] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [notification, setNotification] = useState({ show: false, message: '', type: 'success' });
  const notificationTimerRef = useRef(null);

  const shop = typeof window !== 'undefined' ? localStorage.getItem('shop') : '';

  // جلب المنتجات من Firebase
  const fetchProducts = async () => {
    if (!shop) return;

    try {
      const q = query(collection(db, 'products'), where('shop', '==', shop));
      const snapshot = await getDocs(q);
      const productsList = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      }));

      setProducts(productsList);
      setFilteredProducts(productsList);
    } catch (error) {
      console.error('Error fetching products:', error);
      showNotification('❌ حدث خطأ أثناء جلب المنتجات', 'error');
    } finally {
      setIsLoading(false);
    }
  };

  const fetchWalletNumbers = async () => {
    if (!shop) return;

    try {
      const q = query(collection(db, 'numbers'), where('shop', '==', shop));
      const snapshot = await getDocs(q);
      const numbers = snapshot.docs
        .map((item) => (item.data()?.phone || '').toString().trim())
        .filter(Boolean);

      const uniqueNumbers = [...new Set(numbers)];
      setWalletNumbers(uniqueNumbers);
    } catch (error) {
      console.error('Error fetching wallet numbers:', error);
      setWalletNumbers([]);
    }
  };

  useEffect(() => {
    if (shop) {
      fetchProducts();
      fetchWalletNumbers();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shop]);

  useEffect(() => {
    if (!shop) {
      setProfitRevealHashHex('');
      return undefined;
    }
    let cancelled = false;
    (async () => {
      try {
        const snap = await getDoc(doc(db, 'shopSettings', shop.trim()));
        if (cancelled) return;
        const hex = snap.exists() ? snap.data()?.profitRevealPasswordSha256 : '';
        setProfitRevealHashHex(typeof hex === 'string' ? hex : '');
      } catch (error) {
        console.error('Error loading shop profit settings:', error);
        if (!cancelled) setProfitRevealHashHex('');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [shop, showInvoiceModal]);

  /**
   * إيجاد منتج مطابق تماماً: كود السيستم، باركود المصنع، IMEI/سيريال الموبايل، أو الاسم،
   * أو صيغة اختيار القائمة "كود - اسم".
   */
  const findExactProduct = (rawQuery) => {
    const q = String(rawQuery ?? '').trim();
    if (!q) return null;
    const lower = q.toLowerCase();
    const byIdentifier = products.find((p) => {
      const code = p.code?.toString() || '';
      const barcode = p.barcode?.toString().trim() || '';
      const serial = p.serial?.toString().trim() || '';
      return code === q || (barcode && barcode === q) || (serial && serial !== '0' && serial === q);
    });
    if (byIdentifier) return byIdentifier;
    const byName = products.filter((p) => (p.name?.toLowerCase() || '') === lower);
    if (byName.length === 1) return byName[0];
    const dash = q.indexOf(' - ');
    if (dash > 0) {
      const codePart = q.slice(0, dash).trim();
      return products.find((p) => (p.code?.toString() || '') === codePart) || null;
    }
    return null;
  };

  const tryAddFromSearch = (rawQuery) => {
    const product = findExactProduct(rawQuery);
    if (product) {
      addToCart(product);
      setSearchQuery('');
      return true;
    }
    return false;
  };

  // الإضافة بتتم عند Enter (جهاز الباركود بيبعت Enter بعد الكود) أو عند الاختيار من القائمة،
  // مش أثناء الكتابة — عشان كود "12" ميتضافش وإنت لسه بتكتب "123".
  const handleSearchKeyDown = (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    if (!searchQuery.trim()) return;
    if (tryAddFromSearch(searchQuery)) return;
    if (productSearchOptions.length === 1) {
      const only = products.find((p) => p.id === productSearchOptions[0].id);
      if (only) {
        addToCart(only);
        setSearchQuery('');
        return;
      }
    }
    showNotification('❌ لا يوجد منتج مطابق لهذا الكود/الاسم', 'error');
  };

  const handleSearchChange = (e) => {
    const value = e.target.value;
    setSearchQuery(value);
    // الاختيار من datalist أو اللصق مش بيكون insertText — هنا بس نضيف فوراً
    const inputType = e.nativeEvent?.inputType;
    const isTyping = inputType === 'insertText' || (inputType && inputType.startsWith('delete'));
    if (!isTyping && value.trim()) {
      tryAddFromSearch(value);
    }
  };

  const productSearchOptions = useMemo(() => {
    if (!products.length) return [];
    // المنتجات اللي خلصت (كمية صفر) مش بتظهر في القائمة، لكن لو اتعمل لها سكان هتظهر رسالة "غير متوفر"
    const inStock = products.filter((p) => (Number(p.quantity) || 0) > 0);
    const normalizedQuery = searchQuery.trim();
    if (!normalizedQuery) {
      return inStock.map((product) => ({
        id: product.id,
        value: `${product.code || ''} - ${product.name || ''}`
      }));
    }

    const firstChar = normalizedQuery.charAt(0);
    const isCodeSearch = /\d/.test(firstChar);
    const lowered = normalizedQuery.toLowerCase();

    return inStock
      .filter((product) => {
        const code = product.code?.toString() || '';
        const barcode = product.barcode?.toString() || '';
        const serial = product.serial && product.serial !== '0' ? product.serial.toString() : '';
        const name = product.name?.toLowerCase() || '';
        return isCodeSearch
          ? code.includes(normalizedQuery) || barcode.includes(normalizedQuery) || serial.includes(normalizedQuery)
          : name.includes(lowered);
      })
      .map((product) => ({
        id: product.id,
        value: isCodeSearch ? (product.code?.toString() || '') : (product.name || '')
      }));
  }, [products, searchQuery]);

  // إخفاء الإشعار تلقائياً
  useEffect(() => {
    if (notification.show) {
      if (notificationTimerRef.current) {
        clearTimeout(notificationTimerRef.current);
      }

      notificationTimerRef.current = setTimeout(() => {
        setNotification({ show: false, message: '', type: 'success' });
        notificationTimerRef.current = null;
      }, 1500);

      return () => {
        if (notificationTimerRef.current) {
          clearTimeout(notificationTimerRef.current);
          notificationTimerRef.current = null;
        }
      };
    }
  }, [notification.show]);

  // عند فتح نافذة الخصم: إعادة تهيئة المسودات حسب العربة (فارغ بدل 0)
  useEffect(() => {
    if (!showDiscountModal) return;
    setDiscountDrafts(
      Object.fromEntries(
        cartItems.map((item) => {
          const d = item.itemDiscount || 0;
          return [item.id, d > 0 ? String(d) : ''];
        })
      )
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showDiscountModal]);

  const showNotification = (message, type = 'success') => {
    if (notificationTimerRef.current) {
      clearTimeout(notificationTimerRef.current);
      notificationTimerRef.current = null;
    }
    setNotification({ show: true, message, type });
  };

  // إضافة منتج للـ cart
  const addToCart = (product) => {
    const existingItem = cartItems.find(item => item.id === product.id);

    if (existingItem) {
      // إذا كان المنتج موجود، زيادة الكمية
      const newQuantity = existingItem.quantity + 1;
      if (newQuantity > product.quantity) {
        showNotification('❌ الكمية المطلوبة أكبر من الكمية المتاحة في المخزن', 'error');
        return;
      }
      updateQuantity(product.id, newQuantity);
    } else {
      // إضافة منتج جديد
      if (product.quantity < 1) {
        showNotification('❌ المنتج غير متوفر في المخزن', 'error');
        return;
      }
      setCartItems([...cartItems, { ...product, quantity: 1, itemDiscount: 0 }]);
      showNotification('✅ تم إضافة المنتج للعربة', 'success');
    }
  };

  // تحديث كمية منتج
  const updateQuantity = (productId, newQuantity) => {
    if (newQuantity < 0) return;

    const product = products.find(p => p.id === productId);
    if (!product) return;

    if (newQuantity > product.quantity) {
      showNotification('❌ الكمية المطلوبة أكبر من الكمية المتاحة في المخزن', 'error');
      return;
    }

    if (newQuantity === 0) {
      removeFromCart(productId);
      return;
    }

    setCartItems(cartItems.map(item =>
      item.id === productId ? { ...item, quantity: newQuantity, itemDiscount: item.itemDiscount || 0 } : item
    ));
  };

  // حذف منتج من الـ cart
  const removeFromCart = (productId) => {
    setCartItems(cartItems.filter(item => item.id !== productId));
    showNotification('✅ تم حذف المنتج من العربة', 'success');
  };

  // إعادة تعيين الطلب (Reset Order)
  const handleResetOrder = () => {
    if (cartItems.length === 0) return;
    setCartItems([]);
    setCustomerName('');
    setCustomerPhone('');
    setWalletNumber('');
    setPaymentMethod('cash');
    setPaidAmount('');
    showNotification('✅ تم إعادة تعيين الطلب', 'success');
  };

  /** أقصى خصم مسموح للقطعة الواحدة (ج.م) — السعر النهائي لا يقل عن سعر الجملة */
  const getMaxDiscountPerUnit = (item) => {
    const sell = Number(item.sellPrice) || 0;
    const buy = Number(item.buyPrice) || 0;
    return Math.max(0, sell - buy);
  };

  const calculateGrossRetailSubtotal = () =>
    cartItems.reduce((sum, item) => sum + (Number(item.sellPrice) || 0) * item.quantity, 0);

  const calculateWholesaleSubtotal = () =>
    cartItems.reduce((sum, item) => sum + (Number(item.buyPrice) || 0) * item.quantity, 0);

  /** مجموع أقصى خصم مسموح للفاتورة = فرق إجمالي البيع عن إجمالي الجملة (عند sell ≥ buy لكل سطر) */
  const calculateMaxAllowedTotalDiscount = () =>
    cartItems.reduce((sum, item) => sum + getMaxDiscountPerUnit(item) * item.quantity, 0);

  // حساب إجمالي منتج بعد خصمه
  const calculateItemTotal = (item) => {
    const finalPrice = roundMoney((Number(item.sellPrice) || 0) - (item.itemDiscount || 0));
    return roundMoney(finalPrice * item.quantity);
  };

  // حساب الربح من منتج
  const calculateProfit = (item) => {
    const finalPrice = (Number(item.sellPrice) || 0) - (item.itemDiscount || 0);
    const profitPerUnit = finalPrice - (Number(item.buyPrice) || 0);
    return roundMoney(profitPerUnit * item.quantity);
  };

  // حساب مجموع أرباح جميع المنتجات
  const calculateTotalProfit = () => {
    return cartItems.reduce((sum, item) => sum + calculateProfit(item), 0);
  };

  // حساب الإجمالي بعد خصم الأصناف
  const calculateSubtotal = () => {
    return roundMoney(cartItems.reduce((sum, item) => sum + calculateItemTotal(item), 0));
  };

  // حساب إجمالي الخصم من جميع المنتجات
  const calculateTotalDiscount = () => {
    return roundMoney(cartItems.reduce((sum, item) => sum + (item.itemDiscount || 0) * item.quantity, 0));
  };

  // حساب الضريبة (يمكن تعديلها لاحقاً)
  const calculateTax = () => {
    return 0; // حالياً لا توجد ضريبة
  };

  // حساب الإجمالي بعد الخصم (لا يوجد خصم عام الآن)
  const calculateTotal = () => {
    const subtotal = calculateSubtotal();
    const tax = calculateTax();
    return subtotal + tax;
  };

  const parseDiscountInput = (str) => {
    const t = String(str ?? '').trim().replace(',', '.');
    if (t === '') return { empty: true, num: 0 };
    const num = parseFloat(t);
    if (!Number.isFinite(num)) return { empty: false, num: NaN };
    return { empty: false, num };
  };

  const revertDraftFromCart = (item) => {
    const d = item.itemDiscount || 0;
    setDiscountDrafts((prev) => ({ ...prev, [item.id]: d > 0 ? String(d) : '' }));
  };

  /** التحقق من كل المسودات وتطبيقها على العربة؛ false = رفض الإغلاق */
  const validateAndCommitDiscountDrafts = () => {
    const nextDiscounts = {};
    for (const item of cartItems) {
      const { empty, num } = parseDiscountInput(discountDrafts[item.id]);
      const maxPu = getMaxDiscountPerUnit(item);
      if (empty) {
        nextDiscounts[item.id] = 0;
        continue;
      }
      if (Number.isNaN(num)) {
        showNotification('❌ أدخل قيمة خصم رقمية صحيحة', 'error');
        return false;
      }
      if (num < 0) {
        showNotification('❌ الخصم لا يمكن أن يكون سالباً', 'error');
        return false;
      }
      if (num > maxPu + 1e-9) {
        showNotification(
          `❌ خصم «${item.name}» يتجاوز الحد المسموح (${formatNumber(maxPu)} ج.م للقطعة). الخصم لم يُطبَّق.`,
          'error'
        );
        return false;
      }
      nextDiscounts[item.id] = num;
    }
    setCartItems((prev) =>
      prev.map((i) => ({ ...i, itemDiscount: nextDiscounts[i.id] ?? 0 }))
    );
    return true;
  };

  const tryCloseDiscountModal = () => {
    if (validateAndCommitDiscountDrafts()) {
      setShowDiscountModal(false);
    }
  };

  const handleDiscountDraftChange = (productId, value) => {
    setDiscountDrafts((prev) => ({ ...prev, [productId]: value }));
  };

  /** عند مغادرة الحقل: تطبيق الخصم إن كان صالحاً، وإلا إشعار وإرجاع المسودة دون تغيير العربة */
  const handleDiscountBlur = (item) => {
    const { empty, num } = parseDiscountInput(discountDrafts[item.id]);
    const maxPu = getMaxDiscountPerUnit(item);
    if (empty) {
      setCartItems((prev) =>
        prev.map((i) => (i.id === item.id ? { ...i, itemDiscount: 0 } : i))
      );
      setDiscountDrafts((prev) => ({ ...prev, [item.id]: '' }));
      return;
    }
    if (Number.isNaN(num)) {
      showNotification('❌ قيمة الخصم غير صالحة', 'error');
      revertDraftFromCart(item);
      return;
    }
    if (num < 0) {
      showNotification('❌ الخصم لا يمكن أن يكون سالباً', 'error');
      revertDraftFromCart(item);
      return;
    }
    if (num > maxPu + 1e-9) {
      showNotification(
        `❌ الخصم يتجاوز الحد (${formatNumber(maxPu)} ج.م للقطعة). لم يُطبَّق.`,
        'error'
      );
      revertDraftFromCart(item);
      return;
    }
    setCartItems((prev) =>
      prev.map((i) => (i.id === item.id ? { ...i, itemDiscount: num } : i))
    );
    setDiscountDrafts((prev) => ({ ...prev, [item.id]: num === 0 ? '' : String(num) }));
  };

  /** معاينة سعر القطعة من المسودة إن كانت رقماً صالحاً ضمن الحد، وإلا من العربة */
  const getPreviewDiscountPerUnit = (item) => {
    const maxPu = getMaxDiscountPerUnit(item);
    const { empty, num } = parseDiscountInput(discountDrafts[item.id]);
    if (empty) return item.itemDiscount || 0;
    if (Number.isNaN(num) || num < 0 || num > maxPu + 1e-9) {
      return item.itemDiscount || 0;
    }
    return num;
  };

  // حفظ الفاتورة — كل العمليات (رقم الفاتورة، خصم المخزون، المحفظة، الدين) في Transaction واحدة:
  // يا تتم كلها يا متتمش خالص، ومفيش جهازين يبيعوا نفس القطعة أو ياخدوا نفس رقم الفاتورة.
  const handleSaveInvoice = async () => {
    if (isSaving) return;
    if (cartItems.length === 0) {
      showNotification('❌ الفاتورة فارغة', 'error');
      return;
    }

    if (paymentMethod === 'wallet' && !walletNumber.trim()) {
      showNotification('❌ يرجى إدخال رقم المحفظة', 'error');
      return;
    }

    for (const item of cartItems) {
      const maxPu = getMaxDiscountPerUnit(item);
      if ((item.itemDiscount || 0) > maxPu + 1e-9) {
        showNotification(
          '❌ خصم أحد الأصناف يتجاوز الحد المسموح (لا يمكن بيع الوحدة أقل من سعر الجملة)',
          'error'
        );
        return;
      }
    }

    const total = roundMoney(calculateTotal());
    const tenderedAmount = roundMoney(parseFloat(paidAmount));
    if (!Number.isFinite(parseFloat(paidAmount)) || tenderedAmount < 0) {
      showNotification('❌ يرجى إدخال مبلغ مدفوع صحيح', 'error');
      return;
    }
    const remainingAmount = roundMoney(Math.max(0, total - tenderedAmount));
    if (paymentMethod === 'ajal' && remainingAmount <= 0) {
      showNotification('❌ لا يمكن اختيار آجل عندما يكون المتبقي = 0', 'error');
      return;
    }
    // نقدي/محفظة معناهم سداد فوري بالكامل (لا نسمح بتسجيل متبقي بدون اختيار آجل)
    if (paymentMethod !== 'ajal' && remainingAmount > 0) {
      showNotification('❌ عند اختيار نقدي/محفظة لازم يكون المدفوع = إجمالي الفاتورة (المتبقي يجب أن يكون 0)', 'error');
      return;
    }
    if (paymentMethod === 'wallet' && tenderedAmount > total) {
      showNotification('❌ في الدفع بالمحفظة المدفوع لازم يساوي الإجمالي بالظبط', 'error');
      return;
    }
    // المبلغ اللي دخل الدرج فعلاً (الفكة مش جزء من الفاتورة)
    const paidAmountValue = roundMoney(Math.min(tenderedAmount, total));
    const changeAmount = roundMoney(Math.max(0, tenderedAmount - total));
    const cashierName = typeof window !== 'undefined' ? localStorage.getItem('userName') || '' : '';

    setIsSaving(true);

    try {
      const trimmedWalletNumber = walletNumber.trim();
      let walletRef = null;

      // التحقق من وجود رقم المحفظة قبل استكمال حفظ الفاتورة
      if (paymentMethod === 'wallet') {
        const walletQuery = query(
          collection(db, 'numbers'),
          where('shop', '==', shop),
          where('phone', '==', trimmedWalletNumber)
        );
        const walletSnapshot = await getDocs(walletQuery);

        if (walletSnapshot.empty) {
          showNotification('❌ رقم المحفظة غير موجود في الأرقام المسجلة لهذا الفرع', 'error');
          setIsSaving(false);
          return;
        }
        walletRef = doc(db, 'numbers', walletSnapshot.docs[0].id);
      }

      const invoiceBase = await getCounterBase(db, shop, 'lastInvoiceNumber');
      const saleRef = doc(collection(db, 'sales'));
      const now = new Date();

      // إعداد أسطر الفاتورة
      const invoiceItems = cartItems.map((item) => {
        const unitPrice = roundMoney(item.sellPrice);
        const itemDiscount = roundMoney(item.itemDiscount || 0);
        const invoiceItem = {
          productId: item.id,
          productCode: item.code,
          productName: item.name,
          quantity: item.quantity,
          unitPrice,
          itemDiscount,
          finalPrice: roundMoney(unitPrice - itemDiscount),
          totalPrice: roundMoney(calculateItemTotal(item)),
          buyPrice: roundMoney(item.buyPrice || 0),
          sellPrice: unitPrice,
          profit: roundMoney(calculateProfit(item)),
          type: item.type || 'accessory',
        };
        if (item.barcode) invoiceItem.barcode = item.barcode;

        // بيانات الموبايل (IMEI/المساحة/البطارية/الضمان) — تظهر في الفاتورة المطبوعة
        if (item.type === 'phone') {
          if (item.battery !== undefined) invoiceItem.battery = item.battery;
          if (item.storage !== undefined) invoiceItem.storage = item.storage;
          if (item.serial !== undefined) invoiceItem.serial = item.serial;
          if (item.box !== undefined) invoiceItem.box = item.box;
          if (item.tax !== undefined) invoiceItem.tax = item.tax;
        }
        if (item.warrantyMonths != null && item.warrantyMonths !== '') {
          invoiceItem.warrantyMonths = Number(item.warrantyMonths) || 0;
        }

        return invoiceItem;
      });

      const grossSubtotal = roundMoney(calculateGrossRetailSubtotal());
      const totalDiscount = roundMoney(calculateTotalDiscount());
      const totalProfit = roundMoney(calculateTotalProfit());
      const debtPersonName = customerName.trim() || 'غير معروف';

      const invoiceNumber = await runTransaction(db, async (tx) => {
        // ===== القراءات (لازم كلها قبل أي كتابة) =====
        const productRefs = invoiceItems.map((it) => doc(db, 'products', it.productId));
        const productSnaps = [];
        for (const ref of productRefs) productSnaps.push(await tx.get(ref));
        const walletSnap = walletRef ? await tx.get(walletRef) : null;
        const counter = await reserveInTransaction(tx, db, shop, 'lastInvoiceNumber', invoiceBase, 1);

        productSnaps.forEach((snap, i) => {
          const it = invoiceItems[i];
          if (!snap.exists()) {
            throw new Error(`STOCK:المنتج «${it.productName}» لم يعد موجوداً في المخزن`);
          }
          const available = Number(snap.data().quantity) || 0;
          if (available < it.quantity) {
            throw new Error(`STOCK:الكمية المتاحة من «${it.productName}» الآن ${available} فقط`);
          }
        });
        if (walletRef && !walletSnap?.exists()) {
          throw new Error('STOCK:رقم المحفظة لم يعد موجوداً');
        }

        const number = counter.first;

        // ===== الكتابات =====
        counter.commit();

        tx.set(saleRef, {
          invoiceNumber: number,
          shop,
          customerName: customerName.trim() || '',
          customerPhone: customerPhone.trim() || '',
          paymentMethod,
          walletNumber: paymentMethod === 'wallet' ? trimmedWalletNumber : '',
          items: invoiceItems,
          grossSubtotal,
          totalDiscount,
          subtotal: total,
          total,
          paidAmount: paidAmountValue,
          tenderedAmount,
          changeAmount,
          remainingAmount,
          totalProfit,
          cashierName,
          date: now,
          createdAt: now,
        });

        // خصم المخزون — المنتج لا يُحذف عند الوصول لصفر (عشان الكود ميتكررش والتاريخ ميضيعش)
        productSnaps.forEach((snap, i) => {
          const available = Number(snap.data().quantity) || 0;
          tx.update(productRefs[i], { quantity: available - invoiceItems[i].quantity });
        });

        if (walletRef) {
          const walletCurrentAmount = Number(walletSnap.data()?.amount) || 0;
          tx.update(walletRef, { amount: roundMoney(walletCurrentAmount + paidAmountValue) });
          tx.set(doc(collection(db, 'operations')), {
            commation: '0',
            operationVal: String(paidAmountValue),
            phone: trimmedWalletNumber,
            receiver: '',
            notes: `فاتورة رقم ${number}`,
            shop,
            type: 'استلام',
            userName: cashierName || 'سيستم المحل',
            createdAt: now,
          });
        }

        // الآجل: الفاتورة بتتسجل كمبيعة عادية (عشان تظهر في التقارير والأرباح) + دين على العميل
        // بالمتبقي + قيد سحب من الخزنة بالمتبقي (لأن المبلغ ده مدخلش الدرج). لما العميل يسدد من
        // صفحة الديون بيتسجل إيداع، فالخزنة في الآخر = المحصّل فعلاً.
        if (paymentMethod === 'ajal') {
          const debtRef = doc(collection(db, 'abodDebts'));
          tx.set(debtRef, {
            shop,
            type: 'creditor',
            personName: debtPersonName,
            phone: customerPhone.trim() || '',
            amount: remainingAmount,
            note: `آجل - فاتورة رقم ${number} (الإجمالي: ${total.toFixed(2)} - المدفوع: ${paidAmountValue.toFixed(2)})`,
            saleId: saleRef.id,
            invoiceNumber: number,
            createdAt: Timestamp.fromDate(now),
            updatedAt: Timestamp.fromDate(now),
          });
          tx.set(doc(collection(db, 'treasury')), {
            shop,
            type: 'withdrawal',
            amount: remainingAmount,
            description: `آجل فاتورة رقم ${number} - ${debtPersonName}`,
            debtId: debtRef.id,
            saleId: saleRef.id,
            personName: debtPersonName,
            source: 'debt',
            date: Timestamp.fromDate(now),
            createdAt: now,
          });
        }

        return number;
      });

      // حفظ نسخة من بيانات الفاتورة في localStorage لاستخدامها في صفحة الطباعة
      if (typeof window !== 'undefined') {
        const printableInvoice = {
          docType: 'sale',
          invoiceNumber,
          date: now.toISOString(),
          cashierName,
          customerName: customerName.trim(),
          customerPhone: customerPhone.trim(),
          paymentMethod,
          walletNumber: paymentMethod === 'wallet' ? trimmedWalletNumber : '',
          items: invoiceItems,
          grossSubtotal,
          totalDiscount,
          subtotal: total,
          total,
          paidAmount: paidAmountValue,
          tenderedAmount,
          changeAmount,
          remainingAmount,
        };

        localStorage.setItem('lastInvoice', JSON.stringify(printableInvoice));
      }

      // الانتقال إلى صفحة طباعة الفاتورة
      router.push('/resete');

      // إفراغ الـ cart وإعادة تعيين الحقول
      setCartItems([]);
      setCustomerName('');
      setCustomerPhone('');
      setWalletNumber('');
      setPaymentMethod('cash');
      setPaidAmount('');
      setShowInvoiceModal(false);
      setProfitRevealVisible(false);
      setProfitPwdModalOpen(false);
      setProfitPwdInput('');

      // تحديث قائمة المنتجات
      await fetchProducts();

      // تحديث الإحصائيات في Dashboard
      if (onInvoiceSaved) {
        onInvoiceSaved();
      }

      showNotification(
        paymentMethod === 'ajal'
          ? `✅ تم حفظ الفاتورة رقم ${invoiceNumber} وتسجيل دين آجل بقيمة ${remainingAmount.toFixed(2)} جنيه`
          : `✅ تم حفظ الفاتورة رقم ${invoiceNumber} بنجاح`,
        'success'
      );
    } catch (error) {
      console.error('Error saving invoice:', error);
      const msg = String(error?.message || '');
      if (msg.startsWith('STOCK:')) {
        showNotification(`❌ ${msg.slice(6)}`, 'error');
        fetchProducts();
      } else if (error?.code === 'unavailable' || (typeof navigator !== 'undefined' && !navigator.onLine)) {
        showNotification('❌ لا يوجد اتصال بالإنترنت — حفظ الفاتورة يحتاج اتصال لضمان رقم فاتورة ومخزون صحيح', 'error');
      } else {
        showNotification('❌ حدث خطأ أثناء حفظ الفاتورة', 'error');
      }
    } finally {
      setIsSaving(false);
    }
  };

  // تنسيق الأرقام
  const formatNumber = (num) => {
    return new Intl.NumberFormat('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    }).format(num);
  };

  const invoiceTotal = calculateTotal();
  const paidAmountValue = Number.isFinite(parseFloat(paidAmount)) ? parseFloat(paidAmount) : 0;
  /** أقل من الإجمالي: المتبقي على العميل | أكثر: الفكة (الباقي للعميل) */
  const remainingAmountValue =
    paidAmountValue >= invoiceTotal
      ? paidAmountValue - invoiceTotal
      : invoiceTotal - paidAmountValue;
  const profitDisplayVisible = profitRevealVisible;

  const handleProfitEyeClick = () => {
    if (profitRevealVisible) {
      setProfitRevealVisible(false);
      return;
    }
    if (!profitRevealHashHex) {
      showNotification('❌ لم يضبط المدير كلمة مرور إظهار الربح لهذا الفرع بعد', 'error');
      return;
    }
    setProfitPwdModalOpen(true);
    setProfitPwdInput('');
  };

  const handleProfitPwdSubmit = async (event) => {
    event.preventDefault();
    const shopKey = typeof window !== 'undefined' ? (localStorage.getItem('shop') || '').trim() : '';
    const ok = await verifyProfitRevealPassword(profitPwdInput, shopKey, profitRevealHashHex);
    if (!ok) {
      showNotification('❌ كلمة المرور غير صحيحة', 'error');
      return;
    }
    setProfitRevealVisible(true);
    setProfitPwdModalOpen(false);
    setProfitPwdInput('');
  };

  const closeInvoiceModal = () => {
    setShowInvoiceModal(false);
    setPaidAmount('');
    setProfitRevealVisible(false);
    setProfitPwdModalOpen(false);
    setProfitPwdInput('');
  };

  if (isLoading) {
    return (
      <div className={styles.loading}>
        <p>جاري التحميل...</p>
      </div>
    );
  }

  return (
    <div className={styles.container}>
      {/* Header */}
      <div className={styles.header}>
        <h2 className={styles.headerTitle}>تفاصيل الطلب</h2>
      </div>

      {/* Customer Info */}
      <div className={styles.customerInfo}>
        <div className={styles.customerField}>
          <label className={styles.customerLabel}>اسم العميل</label>
          <input
            type="text"
            value={customerName}
            onChange={(e) => setCustomerName(e.target.value)}
            className={styles.customerInput}
            placeholder="اكتب اسم العميل"
          />
        </div>
        <div className={styles.customerField}>
          <label className={styles.customerLabel}>رقم الهاتف</label>
          <input
            type="tel"
            value={customerPhone}
            onChange={(e) => setCustomerPhone(e.target.value)}
            className={styles.customerInput}
            placeholder="أدخل رقم الهاتف"
          />
        </div>
      </div>

      {/* Search Section */}
      <div className={styles.searchSection}>
        <div className={styles.searchInputContainer}>
          <HiOutlineSearch className={styles.searchIcon} />
          <datalist id="productsList">
            {productSearchOptions.map((productOption) => (
              <option key={productOption.id} value={productOption.value} />
            ))}
          </datalist>
          <input
            type="text"
            list="productsList"
            value={searchQuery}
            onChange={handleSearchChange}
            onKeyDown={handleSearchKeyDown}
            className={styles.searchInput}
            placeholder="امسح الباركود أو اكتب الكود/الاسم/IMEI ثم Enter..."
            autoComplete="off"
          />
        </div>
      </div>


      {/* Order Items Section */}
      <div className={styles.orderItemsSection}>
        <div className={styles.orderItemsHeader}>
          <h3 className={styles.orderItemsTitle}>الطلبات</h3>
          {cartItems.length > 0 && (
            <button className={styles.resetOrderBtn} onClick={handleResetOrder}>
              إعادة الطلب
            </button>
          )}
        </div>
        
        {cartItems.length === 0 ? (
          <div className={styles.emptyCart}>
            <HiOutlineShoppingCart className={styles.emptyCartIcon} />
            <p>الفاتورة فارغة</p>
          </div>
        ) : (
          <div className={styles.orderItemsList}>
            {cartItems.map((item) => (
              <div key={item.id} className={styles.orderItem}>
                <div className={styles.productThumbnail}>
                  <HiOutlineCube />
                </div>
                
                <div className={styles.orderItemContent}>
                  <h4 className={styles.orderItemName}>{item.name}</h4>
                  <p className={styles.orderItemPrice}>{formatNumber(item.sellPrice)} ج.م</p>
                </div>
                
                <div className={styles.quantityControl}>
                  <button
                    className={styles.quantityBtn}
                    onClick={() => updateQuantity(item.id, item.quantity - 1)}
                  >
                    <HiOutlineMinus />
                  </button>
                  <span className={styles.quantityValue}>{item.quantity}</span>
                  <button
                    className={styles.quantityBtn}
                    onClick={() => updateQuantity(item.id, item.quantity + 1)}
                    disabled={item.quantity >= (products.find(p => p.id === item.id)?.quantity || 0)}
                  >
                    <HiOutlinePlus />
                  </button>
                </div>
                
                <button
                  className={styles.removeBtn}
                  onClick={() => removeFromCart(item.id)}
                >
                  <HiOutlineTrash />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Payment Details Section */}
      <div className={styles.paymentDetailsSection}>
        <h3 className={styles.paymentDetailsTitle}>تفاصيل الدفع</h3>
        
        <div className={styles.paymentMethodField}>
          <label className={styles.paymentMethodLabel}>طريقة الدفع</label>
          <div className={styles.paymentMethodValue}>
            {paymentMethod === 'cash' ? 'كاش' : paymentMethod === 'wallet' ? 'محفظة' : 'آجل'}
          </div>
          <div className={styles.paymentOptions}>
            <label className={styles.radioLabel}>
              <input
                type="radio"
                value="cash"
                checked={paymentMethod === 'cash'}
                onChange={(e) => setPaymentMethod(e.target.value)}
                className={styles.radioInput}
              />
              <span>كاش</span>
            </label>
            <label className={styles.radioLabel}>
              <input
                type="radio"
                value="wallet"
                checked={paymentMethod === 'wallet'}
                onChange={(e) => setPaymentMethod(e.target.value)}
                className={styles.radioInput}
              />
              <span>محفظة</span>
            </label>
          </div>
          {paymentMethod === 'wallet' && (
            <>
              <datalist id="walletNumbersList">
                {walletNumbers.map((num) => (
                  <option key={num} value={num} />
                ))}
              </datalist>
              <input
                type="text"
                list="walletNumbersList"
                value={walletNumber}
                onChange={(e) => setWalletNumber(e.target.value)}
                className={styles.walletInput}
                placeholder="أدخل رقم المحفظة"
              />
            </>
          )}
        </div>
        
        <div className={styles.paymentSummary}>
          <div className={styles.summaryRow}>
            <span className={styles.summaryLabel}>الإجمالي قبل الخصم</span>
            <span className={styles.summaryValue}>{formatNumber(calculateGrossRetailSubtotal())} ج.م</span>
          </div>

          {calculateTotalDiscount() > 0 && (
            <div className={styles.summaryRow}>
              <span className={styles.summaryLabel}>الخصم ({calculateGrossRetailSubtotal() > 0 ? Math.round((calculateTotalDiscount() / calculateGrossRetailSubtotal()) * 100) : 0}%)</span>
              <span className={styles.summaryValue}>-{formatNumber(calculateTotalDiscount())} ج.م</span>
            </div>
          )}
          
          {calculateTax() > 0 && (
            <div className={styles.summaryRow}>
              <span className={styles.summaryLabel}>الضريبة ({Math.round((calculateTax() / calculateSubtotal()) * 100)}%)</span>
              <span className={styles.summaryValue}>{formatNumber(calculateTax())} ج.م</span>
            </div>
          )}
          
          <div className={styles.totalRow}>
            <span className={styles.totalLabel}>الإجمالي</span>
            <span className={styles.totalValue}>{formatNumber(calculateTotal())} ج.م</span>
          </div>
        </div>
      </div>

      {/* Footer Button */}
      <div className={styles.footer}>
        <button
          className={styles.confirmPaymentBtn}
          onClick={() => {
            setPaidAmount(String(calculateTotal()));
            setShowInvoiceModal(true);
          }}
          disabled={cartItems.length === 0 || (paymentMethod === 'wallet' && !walletNumber.trim())}
        >
          تأكيد الدفع
        </button>
        {cartItems.length > 0 && (
          <button
            className={styles.discountBtn}
            onClick={() => {
              setCartItems((prev) =>
                prev.map((item) => ({
                  ...item,
                  itemDiscount: Math.min(
                    item.itemDiscount || 0,
                    getMaxDiscountPerUnit(item)
                  ),
                }))
              );
              setShowDiscountModal(true);
            }}
          >
            الخصم
          </button>
        )}
      </div>

      {/* Modal الفاتورة */}
      {showInvoiceModal && (
        <>
          <div className={styles.modalOverlay} onClick={closeInvoiceModal}>
            <div className={styles.modalContent} onClick={(e) => e.stopPropagation()}>
            <h3 className={styles.modalTitle}>معلومات الفاتورة</h3>
            
            <div className={styles.modalForm}>
              <div className={styles.formGroup}>
                <label className={styles.formLabel}>اسم العميل</label>
                <input
                  type="text"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  className={styles.formInput}
                  placeholder="أدخل اسم العميل (اختياري)"
                />
              </div>
              
              <div className={styles.formGroup}>
                <label className={styles.formLabel}>رقم الموبايل</label>
                <input
                  type="tel"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  className={styles.formInput}
                  placeholder="أدخل رقم الموبايل (اختياري)"
                />
              </div>
              
              {paymentMethod === 'wallet' && (
                <div className={styles.formGroup}>
                  <label className={styles.formLabel}>رقم المحفظة *</label>
                  <input
                    type="text"
                    list="walletNumbersList"
                    value={walletNumber}
                    onChange={(e) => setWalletNumber(e.target.value)}
                    className={styles.formInput}
                    placeholder="أدخل رقم المحفظة"
                    required
                  />
                </div>
              )}
              
              <div className={styles.formGroup}>
                <label className={styles.formLabel}>طريقة الدفع</label>
                <div className={styles.paymentOptions}>
                  <label className={styles.radioLabel}>
                    <input
                      type="radio"
                      value="cash"
                      checked={paymentMethod === 'cash'}
                      onChange={(e) => setPaymentMethod(e.target.value)}
                      className={styles.radioInput}
                    />
                    <span>نقدي</span>
                  </label>
                  <label className={styles.radioLabel}>
                    <input
                      type="radio"
                      value="wallet"
                      checked={paymentMethod === 'wallet'}
                      onChange={(e) => setPaymentMethod(e.target.value)}
                      className={styles.radioInput}
                    />
                    <span>محفظة</span>
                  </label>
                  <label className={styles.radioLabel}>
                    <input
                      type="radio"
                      value="ajal"
                      checked={paymentMethod === 'ajal'}
                      onChange={(e) => setPaymentMethod(e.target.value)}
                      className={styles.radioInput}
                    />
                    <span>آجل</span>
                  </label>
                </div>
              </div>
              
              <div className={styles.modalSummary}>
                <div className={styles.modalSummaryRow}>
                  <span>الإجمالي قبل الخصم:</span>
                  <span>{formatNumber(calculateGrossRetailSubtotal())} ج.م</span>
                </div>
                <div className={`${styles.modalSummaryRow} ${styles.modalSummaryRowProfit}`}>
                  <div className={styles.profitLabelGroup}>
                    <button
                      type="button"
                      className={styles.profitEyeBtn}
                      onClick={handleProfitEyeClick}
                      aria-label={profitRevealVisible ? 'إخفاء الربح' : 'إظهار الربح'}
                    >
                      {profitRevealVisible ? (
                        <HiOutlineEyeOff className={styles.profitEyeIcon} />
                      ) : (
                        <HiOutlineEye className={styles.profitEyeIcon} />
                      )}
                    </button>
                    <span>الربح:</span>
                  </div>
                  <span className={profitDisplayVisible ? undefined : styles.profitMasked}>
                    {profitDisplayVisible
                      ? `${formatNumber(calculateTotalProfit())} ج.م`
                      : '••••••'}
                  </span>
                </div>
                <div className={styles.modalSummaryRow}>
                  <span>الإجمالي النهائي:</span>
                  <span className={styles.modalTotal}>{formatNumber(calculateTotal())} ج.م</span>
                </div>
              </div>

              <div className={styles.formGroup}>
                <label className={styles.formLabel}>المدفوع</label>
                <input
                  type="number"
                  value={paidAmount}
                  onChange={(e) => setPaidAmount(e.target.value)}
                  className={styles.formInput}
                  placeholder="0.00"
                  step="0.01"
                  min="0"
                />
              </div>

              <div className={styles.formGroup}>
                <label className={styles.formLabel}>
                  {paidAmountValue > invoiceTotal ? 'الفكة (الباقي للعميل)' : 'المتبقي'}
                </label>
                <input
                  type="text"
                  value={`${formatNumber(remainingAmountValue)} ج.م`}
                  className={styles.formInput}
                  disabled
                />
              </div>
              
              <div className={styles.modalActions}>
                <button
                  className={styles.modalCancelBtn}
                  onClick={closeInvoiceModal}
                  disabled={isSaving}
                >
                  إلغاء
                </button>
                <button
                  className={styles.modalSaveBtn}
                  onClick={handleSaveInvoice}
                  disabled={isSaving}
                >
                  {isSaving ? 'جاري الحفظ...' : 'إضافة الفاتورة'}
                </button>
              </div>
            </div>
          </div>
          </div>
          {profitPwdModalOpen && (
            <div
              className={styles.profitPwdOverlay}
              onClick={() => setProfitPwdModalOpen(false)}
              role="presentation"
            >
              <div className={styles.profitPwdModal} onClick={(e) => e.stopPropagation()} role="dialog">
                <h4 className={styles.profitPwdTitle}>إظهار الربح</h4>
                <p className={styles.profitPwdHint}>أدخل كلمة المرور التي ضبطها المدير في الإعدادات.</p>
                <form className={styles.profitPwdForm} onSubmit={handleProfitPwdSubmit}>
                  <input
                    type="password"
                    className={styles.formInput}
                    value={profitPwdInput}
                    onChange={(e) => setProfitPwdInput(e.target.value)}
                    placeholder="كلمة المرور"
                    autoComplete="off"
                    autoFocus
                  />
                  <div className={styles.profitPwdActions}>
                    <button
                      type="button"
                      className={styles.modalCancelBtn}
                      onClick={() => setProfitPwdModalOpen(false)}
                    >
                      إلغاء
                    </button>
                    <button type="submit" className={styles.modalSaveBtn}>
                      تأكيد
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}
        </>
      )}

      {/* Notification */}
      {notification.show && (
        <div
          className={`${styles.notification} ${styles[notification.type]}`}
          onClick={() => setNotification({ show: false, message: '', type: 'success' })}
        >
          <span>{notification.message}</span>
        </div>
      )}

      {/* Discount Modal */}
      {showDiscountModal && (
        <div className={styles.discountModalOverlay} onClick={tryCloseDiscountModal}>
          <div className={styles.discountModalContent} onClick={(e) => e.stopPropagation()}>
            <div className={styles.discountModalHeader}>
              <h3 className={styles.discountModalTitle}>الخصومات</h3>
              <button type="button" className={styles.discountModalCloseBtn} onClick={tryCloseDiscountModal}>
                ×
              </button>
            </div>

            <div className={styles.discountModalBody}>
              {cartItems.length === 0 ? (
                <div className={styles.emptyDiscountState}>
                  <p>لا توجد منتجات في الفاتورة</p>
                </div>
              ) : (
                <>
                  <div className={styles.discountInvoiceSummary}>
                    <p className={styles.discountSummaryLine}>
                      إجمالي البيع (قبل الخصم):{' '}
                      <strong>{formatNumber(calculateGrossRetailSubtotal())} ج.م</strong>
                    </p>
                    <p className={styles.discountSummaryLine}>
                      إجمالي سعر الجملة:{' '}
                      <strong>{formatNumber(calculateWholesaleSubtotal())} ج.م</strong>
                    </p>
                    <p className={styles.discountSummaryLine}>
                      أقصى خصم إجمالي مسموح:{' '}
                      <strong>{formatNumber(calculateMaxAllowedTotalDiscount())} ج.م</strong>
                    </p>
                    <p className={styles.discountSummaryHint}>
                      الخصم يُدخل للقطعة الواحدة؛ الحد الأقصى للقطعة = سعر البيع − سعر الجملة حتى يصبح الإجمالي بعد الخصم لا يقل عن إجمالي الجملة.
                    </p>
                  </div>
                  {cartItems.map((item) => {
                    const previewDiscount = getPreviewDiscountPerUnit(item);
                    const finalPrice = item.sellPrice - previewDiscount;
                    const buyPrice = item.buyPrice || 0;
                    const maxPerUnit = getMaxDiscountPerUnit(item);
                    const draftVal =
                      Object.prototype.hasOwnProperty.call(discountDrafts, item.id) &&
                      discountDrafts[item.id] !== undefined
                        ? discountDrafts[item.id]
                        : (item.itemDiscount || 0) > 0
                          ? String(item.itemDiscount)
                          : '';

                    return (
                      <div key={item.id} className={styles.discountItemRow}>
                        <div className={styles.discountItemInfo}>
                          <h4 className={styles.discountItemName}>{item.name}</h4>
                          <div className={styles.discountItemPrices}>
                            <span className={styles.discountPriceLabel}>سعر البيع: {formatNumber(item.sellPrice)} ج.م</span>
                            <span className={styles.discountPriceLabel}>سعر الجملة: {formatNumber(buyPrice)} ج.م</span>
                          </div>
                        </div>

                        <div className={styles.discountInputSection}>
                          <label className={styles.discountInputLabel}>
                            خصم القطعة (ج.م) — أقصى {formatNumber(maxPerUnit)}:
                          </label>
                          <input
                            type="text"
                            inputMode="decimal"
                            autoComplete="off"
                            placeholder=""
                            value={draftVal}
                            onChange={(e) => handleDiscountDraftChange(item.id, e.target.value)}
                            onBlur={() => handleDiscountBlur(item)}
                            className={styles.discountInput}
                          />
                          <div className={styles.discountFinalPrice}>
                            سعر القطعة بعد الخصم: {formatNumber(finalPrice)} ج.م
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </>
              )}
            </div>

            <div className={styles.discountModalActions}>
              <button type="button" className={styles.discountCancelBtn} onClick={tryCloseDiscountModal}>
                إغلاق
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

