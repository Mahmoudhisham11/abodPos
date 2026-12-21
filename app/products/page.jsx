'use client';
import { useState, useEffect, useRef, useMemo } from 'react';
import { createRoot } from 'react-dom/client';
import { db } from '@/app/firebase';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { buildLabelsDocument, printBarcodeLabels } from '@/lib/barcodeLabels';
import { HiOutlineBellAlert, HiOutlinePrinter, HiXMark } from 'react-icons/hi2';
import styles from './styles.module.css';
import Topbar from '@/components/Dashboard/Topbar';
import Sidebar from '@/components/Dashboard/Sidebar';
import ProductsListPrintContent from '@/components/ProductsListPrintContent';
import ForbiddenAccess from '@/components/ForbiddenAccess';
import useClientRole from '@/hooks/useClientRole';
import useRoutePermission from '@/hooks/useRoutePermission';

const LOW_STOCK_ALERT_QTY = 3;

export default function Products() {
  const allowed = useRoutePermission('/products');
  const [products, setProducts] = useState([]);
  const [filteredProducts, setFilteredProducts] = useState([]);
  const [filterType, setFilterType] = useState('all'); // 'all' | 'phone' | 'accessory'
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [printProduct, setPrintProduct] = useState(null);
  const [labelCopies, setLabelCopies] = useState(1);
  const [showOutOfStock, setShowOutOfStock] = useState(false);
  const [showLowStockModal, setShowLowStockModal] = useState(false);

  const shop = typeof window !== 'undefined' ? localStorage.getItem('shop') : '';
  const { isRoleReady } = useClientRole();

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

      // ترتيب حسب الكود تنازلياً
      productsList.sort((a, b) => {
        const codeA = a.code || 0;
        const codeB = b.code || 0;
        return codeB - codeA;
      });

      setProducts(productsList);
      setFilteredProducts(productsList);
    } catch (error) {
      console.error('Error fetching products:', error);
    } finally {
      setIsLoading(false);
    }
  };

  // جلب المنتجات عند تحميل الصفحة
  useEffect(() => {
    if (shop) {
      fetchProducts();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shop]);

  // تصفية المنتجات حسب النوع والبحث
  useEffect(() => {
    let filtered = [...products];

    // تصفية حسب النوع
    if (filterType !== 'all') {
      filtered = filtered.filter(product => product.type === filterType);
    }

    // المنتجات اللي كميتها صفر بقت بتفضل محفوظة (عشان الكود ميتكررش) — مخفية افتراضياً
    if (!showOutOfStock) {
      filtered = filtered.filter(product => (Number(product.quantity) || 0) > 0);
    }

    // تصفية حسب البحث
    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase();
      filtered = filtered.filter(product => {
        const codeMatch = product.code?.toString().includes(searchQuery);
        const nameMatch = product.name?.toLowerCase().includes(query);
        const barcodeMatch = product.barcode ? String(product.barcode).includes(searchQuery.trim()) : false;
        const serialMatch = product.serial ? String(product.serial).includes(searchQuery.trim()) : false;
        return codeMatch || nameMatch || barcodeMatch || serialMatch;
      });
    }

    setFilteredProducts(filtered);
  }, [products, filterType, searchQuery, showOutOfStock]);

  const lowStockProducts = useMemo(
    () =>
      products.filter((p) => {
        const q = Number(p.quantity);
        const qty = Number.isFinite(q) ? q : 0;
        // جهاز بـ IMEI اتباع (كميته صفر) مش نقص مخزون — ده جهاز فريد خلص
        const soldUniquePhone = p.type === 'phone' && p.serial && p.serial !== '0' && qty <= 0;
        return qty <= LOW_STOCK_ALERT_QTY && !soldUniquePhone;
      }),
    [products]
  );

  const lowStockPhones = useMemo(
    () => lowStockProducts.filter((p) => p.type === 'phone'),
    [lowStockProducts]
  );

  const lowStockAccessories = useMemo(
    () => lowStockProducts.filter((p) => p.type !== 'phone'),
    [lowStockProducts]
  );

  // حساب الإحصائيات
  const calculateStats = () => {
    const totalBuyPrice = filteredProducts.reduce((sum, product) => {
      const buyPrice = product.buyPrice || 0;
      const quantity = product.quantity || 0;
      return sum + (buyPrice * quantity);
    }, 0);

    const totalQuantity = filteredProducts.reduce((sum, product) => {
      return sum + (product.quantity || 0);
    }, 0);

    const totalSellPrice = filteredProducts.reduce((sum, product) => {
      const sellPrice = product.sellPrice || 0;
      const quantity = product.quantity || 0;
      return sum + (sellPrice * quantity);
    }, 0);

    return {
      totalBuyPrice,
      totalQuantity,
      totalSellPrice
    };
  };

  const stats = calculateStats();

  // تنسيق التاريخ
  const formatDate = (date) => {
    if (!date) return 'غير محدد';

    try {
      let dateObj;
      if (date.toDate) {
        // Firebase Timestamp
        dateObj = date.toDate();
      } else if (date instanceof Date) {
        dateObj = date;
      } else {
        dateObj = new Date(date);
      }

      const day = dateObj.getDate().toString().padStart(2, '0');
      const month = (dateObj.getMonth() + 1).toString().padStart(2, '0');
      const year = dateObj.getFullYear();
      const hours = dateObj.getHours().toString().padStart(2, '0');
      const minutes = dateObj.getMinutes().toString().padStart(2, '0');

      return `${day}/${month}/${year} ${hours}:${minutes}`;
    } catch (error) {
      return 'غير محدد';
    }
  };

  // تنسيق الأرقام (بالإنجليزية)
  const formatNumber = (num) => {
    return new Intl.NumberFormat('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    }).format(num);
  };

  // فتح نافذة طباعة الباركود
  const handlePrintBarcode = (product) => {
    setLabelCopies(1);
    setPrintProduct(product);
  };

  // طباعة الاستيكرات (iframe مستقل بمقاس الاستيكر، وعدد نسخ قابل للتحديد)
  const handlePrint = () => {
    if (!printProduct) return;
    printBarcodeLabels(printProduct, labelCopies);
  };

  const labelPreviewHtml = useMemo(
    () => (printProduct && typeof window !== 'undefined' ? buildLabelsDocument(printProduct, 1) : ''),
    [printProduct]
  );

  // إغلاق نافذة الطباعة
  const handleClosePrint = () => {
    setPrintProduct(null);
  };

  const buildProductsFilterDescription = () => {
    let desc =
      filterType === 'all' ? 'الكل' : filterType === 'phone' ? 'موبايلات' : 'أكسسوارات';
    if (searchQuery.trim()) {
      desc += ` — بحث: ${searchQuery.trim()}`;
    }
    return desc;
  };

  const handlePrintProductsList = () => {
    if (typeof window === 'undefined') return;
    if (!filteredProducts.length) {
      window.alert('لا توجد منتجات للطباعة حسب الفلتر الحالي');
      return;
    }

    const printRoot = document.createElement('div');
    printRoot.className = 'products-list-print-root';
    document.body.appendChild(printRoot);

    const root = createRoot(printRoot);
    root.render(
      <ProductsListPrintContent
        products={filteredProducts}
        shop={shop}
        filterDescription={buildProductsFilterDescription()}
        printedAt={new Date().toLocaleString('ar-EG')}
        formatNumber={formatNumber}
        stats={calculateStats()}
      />
    );

    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        window.print();
        setTimeout(() => {
          try {
            root.unmount();
            if (printRoot && document.body.contains(printRoot)) {
              printRoot.remove();
            }
          } catch (error) {
            console.error('Error cleaning up products list print root:', error);
            if (printRoot && document.body.contains(printRoot)) {
              try {
                printRoot.remove();
              } catch (e) {
                console.warn('Products print root already removed');
              }
            }
          }
        }, 100);
      });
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
      <div className={styles.loading}>
        <p>جاري التحميل...</p>
      </div>
    );
  }

  return (
    <div className={styles.container}>
      <Topbar />
      <div className={styles.content}>
        <Sidebar activeNav="المخزون" />
        <main className={styles.main}>
          <div className={styles.header}>
            <div className={styles.headerTitleRow}>
              <h1 className={styles.pageTitle}>المنتجات</h1>
              <div className={styles.btns}>
                <button
                  type="button"
                  className={styles.lowStockBellBtn}
                  onClick={() => setShowLowStockModal(true)}
                  aria-label="تنبيهات المخزون"
                  title="تنبيهات المخزون"
                >
                  <HiOutlineBellAlert className={styles.lowStockBellIcon} />
                  {lowStockProducts.length > 0 ? (
                    <span className={styles.lowStockBellBadge}>{lowStockProducts.length}</span>
                  ) : null}
                </button>
                <button
                  type="button"
                  className={styles.productsPrintBtn}
                  onClick={handlePrintProductsList}
                  aria-label="طباعة قائمة المنتجات"
                  title="طباعة قائمة المنتجات (حسب الفلتر الحالي)"
                >
                  <HiOutlinePrinter className={styles.productsPrintIcon} />
                </button>
              </div>
            </div>
          </div>

          {/* كروت الإحصائيات */}
          <div className={styles.statsCards}>
            <div className={styles.statCard}>
              <div className={styles.statIcon} style={{ backgroundColor: 'rgba(59, 130, 246, 0.1)', color: 'var(--primary)' }}>
                💰
              </div>
              <div className={styles.statInfo}>
                <h3 className={styles.statTitle}>إجمالي سعر الجملة</h3>
                <p className={styles.statValue}>{formatNumber(stats.totalBuyPrice)} ج.م</p>
              </div>
            </div>

            <div className={styles.statCard}>
              <div className={styles.statIcon} style={{ backgroundColor: 'rgba(34, 197, 94, 0.1)', color: 'var(--success)' }}>
                📦
              </div>
              <div className={styles.statInfo}>
                <h3 className={styles.statTitle}>إجمالي عدد القطع</h3>
                <p className={styles.statValue}>{stats.totalQuantity.toLocaleString('en-US')} قطعة</p>
              </div>
            </div>

            <div className={styles.statCard}>
              <div className={styles.statIcon} style={{ backgroundColor: 'rgba(239, 68, 68, 0.1)', color: 'var(--danger)' }}>
                💵
              </div>
              <div className={styles.statInfo}>
                <h3 className={styles.statTitle}>إجمالي سعر البيع</h3>
                <p className={styles.statValue}>{formatNumber(stats.totalSellPrice)} ج.م</p>
              </div>
            </div>
          </div>

          {/* Toggle والبحث */}
          <div className={styles.filtersSection}>
            <div className={styles.typeToggle}>
              <button
                type="button"
                className={`${styles.toggleBtn} ${filterType === 'all' ? styles.active : ''}`}
                onClick={() => setFilterType('all')}
              >
                الكل
              </button>
              <button
                type="button"
                className={`${styles.toggleBtn} ${filterType === 'phone' ? styles.active : ''}`}
                onClick={() => setFilterType('phone')}
              >
                موبايلات
              </button>
              <button
                type="button"
                className={`${styles.toggleBtn} ${filterType === 'accessory' ? styles.active : ''}`}
                onClick={() => setFilterType('accessory')}
              >
                أكسسوارات
              </button>
              <button
                type="button"
                className={`${styles.toggleBtn} ${showOutOfStock ? styles.active : ''}`}
                onClick={() => setShowOutOfStock((v) => !v)}
                title="إظهار المنتجات اللي كميتها صفر (الأجهزة المباعة مثلاً)"
              >
                {showOutOfStock ? 'إخفاء النافد' : 'إظهار النافد'}
              </button>
            </div>

            <div className={styles.searchSection}>
              <datalist id="productsList">
                {products.map((product) => (
                  <option key={product.id} value={product.name}>
                    {product.name}
                  </option>
                ))}
              </datalist>
              <input
                list="productsList"
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className={styles.searchInput}
                placeholder="ابحث بكود أو اسم المنتج..."
              />
            </div>
          </div>

          {/* جدول المنتجات */}
          <div className={styles.tableContainer}>
            <table className={styles.productsTable}>
              <thead>
                <tr>
                  {filterType === 'phone' ? (
                    <>
                      <th>الكود</th>
                      <th>اسم المنتج</th>
                      <th>البطارية</th>
                      <th>المساحة</th>
                      <th>السريال</th>
                      <th>بكرتونة</th>
                      <th>الضريبة</th>
                      <th>الكمية</th>
                      <th>سعر الجملة</th>
                      <th>سعر البيع</th>
                      <th>التاريخ</th>
                      <th>طباعة</th>
                    </>
                  ) : (
                    <>
                      <th>الكود</th>
                      <th>اسم المنتج</th>
                      <th>النوع</th>
                      <th>سعر الجملة</th>
                      <th>سعر البيع</th>
                      <th>الكمية</th>
                      <th>التاريخ</th>
                      <th>طباعة</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody>
                {filteredProducts.length === 0 ? (
                  <tr>
                    <td colSpan={filterType === 'phone' ? 12 : 8} className={styles.emptyRow}>
                      لا توجد منتجات
                    </td>
                  </tr>
                ) : (
                  filteredProducts.map((product) => (
                    <tr key={product.id}>
                      {filterType === 'phone' ? (
                        <>
                          <td className={styles.numberCell}>{product.code || 'غير محدد'}</td>
                          <td className={styles.productNameCell}>{product.name || 'غير محدد'}</td>
                          <td className={styles.numberCell}>{product.battery || '-'}</td>
                          <td className={styles.numberCell}>{product.storage || '-'}</td>
                          <td className={styles.serialCell}>{product.serial || '-'}</td>
                          <td>
                            <span className={`${styles.statusBadge} ${product.box ? styles.yes : styles.no}`}>
                              {product.box ? 'نعم' : 'لا'}
                            </span>
                          </td>
                          <td>
                            <span className={`${styles.statusBadge} ${product.tax ? styles.tax : styles.paid}`}>
                              {product.tax ? 'بضريبة' : 'مدفوع'}
                            </span>
                          </td>
                          <td className={styles.numberCell}>{product.quantity || 0}</td>
                          <td className={styles.priceCell}>{formatNumber(product.buyPrice || 0)} ج.م</td>
                          <td className={styles.priceCell}>{formatNumber(product.sellPrice || 0)} ج.م</td>
                          <td>{formatDate(product.date)}</td>
                          <td>
                            <button
                              className={styles.printBtn}
                              onClick={() => handlePrintBarcode(product)}
                              title="طباعة الباركود"
                            >
                              <HiOutlinePrinter className={styles.printIcon} />
                            </button>
                          </td>
                        </>
                      ) : (
                        <>
                          <td className={styles.numberCell}>{product.code || 'غير محدد'}</td>
                          <td className={styles.productNameCell}>{product.name || 'غير محدد'}</td>
                          <td>
                            <span className={`${styles.typeBadge} ${styles[product.type]}`}>
                              {product.type === 'phone' ? 'موبايل' : 'أكسسوار'}
                            </span>
                          </td>
                          <td className={styles.priceCell}>{formatNumber(product.buyPrice || 0)} ج.م</td>
                          <td className={styles.priceCell}>{formatNumber(product.sellPrice || 0)} ج.م</td>
                          <td className={styles.numberCell}>{product.quantity || 0}</td>
                          <td>{formatDate(product.date)}</td>
                          <td>
                            <button
                              className={styles.printBtn}
                              onClick={() => handlePrintBarcode(product)}
                              title="طباعة الباركود"
                            >
                              <HiOutlinePrinter className={styles.printIcon} />
                            </button>
                          </td>
                        </>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </main>
      </div>

      {showLowStockModal && (
        <div className={styles.lowStockModal} onClick={() => setShowLowStockModal(false)}>
          <div className={styles.lowStockModalContent} onClick={(e) => e.stopPropagation()}>
            <div className={styles.lowStockModalHeader}>
              <h2 className={styles.lowStockModalTitle}>
                تنبيهات المخزون (كمية {LOW_STOCK_ALERT_QTY} أو أقل)
              </h2>
              <button
                type="button"
                className={styles.lowStockModalClose}
                onClick={() => setShowLowStockModal(false)}
                aria-label="إغلاق"
              >
                <HiXMark />
              </button>
            </div>
            {lowStockProducts.length === 0 ? (
              <p className={styles.lowStockEmpty}>لا توجد منتجات وصلت للكمية المحددة</p>
            ) : (
              <div className={styles.lowStockTablesWrap}>
                {lowStockPhones.length > 0 ? (
                  <div className={styles.lowStockTableBlock}>
                    <h3 className={styles.lowStockSubheading}>موبايلات</h3>
                    <div className={styles.lowStockTableScroll}>
                      <div className={styles.tableContainer}>
                        <table className={styles.productsTable}>
                          <thead>
                            <tr>
                              <th>الكود</th>
                              <th>اسم المنتج</th>
                              <th>البطارية</th>
                              <th>المساحة</th>
                              <th>السريال</th>
                              <th>بكرتونة</th>
                              <th>الضريبة</th>
                              <th>الكمية</th>
                              <th>سعر الجملة</th>
                              <th>سعر البيع</th>
                              <th>التاريخ</th>
                              <th>طباعة</th>
                            </tr>
                          </thead>
                          <tbody>
                            {lowStockPhones.map((product) => (
                              <tr key={product.id}>
                                <td className={styles.numberCell}>{product.code || 'غير محدد'}</td>
                                <td className={styles.productNameCell}>{product.name || 'غير محدد'}</td>
                                <td className={styles.numberCell}>{product.battery || '-'}</td>
                                <td className={styles.numberCell}>{product.storage || '-'}</td>
                                <td className={styles.serialCell}>{product.serial || '-'}</td>
                                <td>
                                  <span className={`${styles.statusBadge} ${product.box ? styles.yes : styles.no}`}>
                                    {product.box ? 'نعم' : 'لا'}
                                  </span>
                                </td>
                                <td>
                                  <span className={`${styles.statusBadge} ${product.tax ? styles.tax : styles.paid}`}>
                                    {product.tax ? 'بضريبة' : 'مدفوع'}
                                  </span>
                                </td>
                                <td className={styles.numberCell}>{product.quantity || 0}</td>
                                <td className={styles.priceCell}>{formatNumber(product.buyPrice || 0)} ج.م</td>
                                <td className={styles.priceCell}>{formatNumber(product.sellPrice || 0)} ج.م</td>
                                <td>{formatDate(product.date)}</td>
                                <td>
                                  <button
                                    type="button"
                                    className={styles.printBtn}
                                    onClick={() => {
                                      setShowLowStockModal(false);
                                      handlePrintBarcode(product);
                                    }}
                                    title="طباعة الباركود"
                                  >
                                    <HiOutlinePrinter className={styles.printIcon} />
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                ) : null}
                {lowStockAccessories.length > 0 ? (
                  <div className={styles.lowStockTableBlock}>
                    <h3 className={styles.lowStockSubheading}>أكسسوارات</h3>
                    <div className={styles.lowStockTableScroll}>
                      <div className={styles.tableContainer}>
                        <table className={styles.productsTable}>
                          <thead>
                            <tr>
                              <th>الكود</th>
                              <th>اسم المنتج</th>
                              <th>النوع</th>
                              <th>سعر الجملة</th>
                              <th>سعر البيع</th>
                              <th>الكمية</th>
                              <th>التاريخ</th>
                              <th>طباعة</th>
                            </tr>
                          </thead>
                          <tbody>
                            {lowStockAccessories.map((product) => (
                              <tr key={product.id}>
                                <td className={styles.numberCell}>{product.code || 'غير محدد'}</td>
                                <td className={styles.productNameCell}>{product.name || 'غير محدد'}</td>
                                <td>
                                  <span className={`${styles.typeBadge} ${styles[product.type]}`}>
                                    {product.type === 'phone' ? 'موبايل' : 'أكسسوار'}
                                  </span>
                                </td>
                                <td className={styles.priceCell}>{formatNumber(product.buyPrice || 0)} ج.م</td>
                                <td className={styles.priceCell}>{formatNumber(product.sellPrice || 0)} ج.م</td>
                                <td className={styles.numberCell}>{product.quantity || 0}</td>
                                <td>{formatDate(product.date)}</td>
                                <td>
                                  <button
                                    type="button"
                                    className={styles.printBtn}
                                    onClick={() => {
                                      setShowLowStockModal(false);
                                      handlePrintBarcode(product);
                                    }}
                                    title="طباعة الباركود"
                                  >
                                    <HiOutlinePrinter className={styles.printIcon} />
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                ) : null}
              </div>
            )}
          </div>
        </div>
      )}

      {/* نافذة طباعة الباركود */}
      {printProduct && (
        <div className={`${styles.printModal} barcode-print-modal`}>
          <div className={styles.printContent}>
            <div className={styles.printHeader}>
              <h2>طباعة الباركود</h2>
              <div className={styles.printActions}>
                <button
                  className={styles.printButton}
                  onClick={handlePrint}
                >
                  طباعة
                </button>
                <button className={styles.closeButton} onClick={handleClosePrint}>
                  إغلاق
                </button>
              </div>
            </div>

            <div className={styles.barcodeContainer}>
              {/* معاينة مطابقة للطباعة بالظبط (38×25mm) */}
              <iframe
                title="معاينة الاستيكر"
                srcDoc={labelPreviewHtml}
                style={{ width: '38mm', height: '25mm', border: '1px dashed #999', background: '#fff', transform: 'scale(2)', transformOrigin: 'top center', margin: '0 auto 26mm', display: 'block' }}
              />
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', justifyContent: 'center', flexWrap: 'wrap' }}>
                <label htmlFor="labelCopies">عدد الاستيكرات:</label>
                <input
                  id="labelCopies"
                  type="number"
                  min="1"
                  max="500"
                  value={labelCopies}
                  onChange={(e) => setLabelCopies(Math.max(1, Math.min(500, parseInt(e.target.value, 10) || 1)))}
                  style={{ width: 80, padding: 4 }}
                />
                {(Number(printProduct.quantity) || 0) > 1 && (
                  <button
                    type="button"
                    className={styles.closeButton}
                    onClick={() => setLabelCopies(Math.min(500, Number(printProduct.quantity) || 1))}
                  >
                    نسخة لكل قطعة ({printProduct.quantity})
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

