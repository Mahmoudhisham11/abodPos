/**
 * صلاحيات الوصول للصفحات — افتراضيات الكاشير + overrides من abodUsers.routeOverrides
 */

export const ROUTE_OVERRIDES_STORAGE_KEY = 'routeOverrides';

/** مسارات يُمنع الكاشير منها افتراضياً (سلوك ما قبل الصلاحيات الدقيقة) */
export const CASHIER_BLOCKED_ROUTES = [
  '/add-product',
  '/products',
  '/returns',
  '/invoices',
  '/debts',
  '/reports',
];

/** مسارات تُعرض في إعدادات الصلاحيات مع تسمية عربية */
export const MANAGEABLE_ROUTES = [
  { path: '/', label: 'لوحة التحكم' },
  { path: '/expenses', label: 'المصاريف' },
  { path: '/add-product', label: 'إضافة منتج' },
  { path: '/products', label: 'عرض المنتجات' },
  { path: '/returns', label: 'المرتجعات' },
  { path: '/invoices', label: 'الفواتير' },
  { path: '/debts', label: 'الديون' },
  { path: '/reports', label: 'التقارير' },
  { path: '/settings', label: 'الإعدادات' },
];

export function normalizeRoutePath(path) {
  if (!path || path === '/') return '/';
  const p = String(path).trim();
  return p.endsWith('/') && p.length > 1 ? p.slice(0, -1) : p;
}

export function defaultCashierAllowed(path) {
  const p = normalizeRoutePath(path);
  return !CASHIER_BLOCKED_ROUTES.includes(p);
}

/**
 * @param {string} role
 * @param {string} path
 * @param {Record<string, boolean> | null | undefined} routeOverrides
 */
export function canAccessRoute(role, path, routeOverrides) {
  const p = normalizeRoutePath(path);
  if (role === 'manager') return true;

  const overrides =
    routeOverrides && typeof routeOverrides === 'object' && !Array.isArray(routeOverrides)
      ? routeOverrides
      : {};

  if (Object.prototype.hasOwnProperty.call(overrides, p)) {
    return overrides[p] === true;
  }

  return defaultCashierAllowed(p);
}

export function readRouteOverridesClient() {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(ROUTE_OVERRIDES_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed;
  } catch {
    return {};
  }
}

export function writeRouteOverridesClient(obj) {
  if (typeof window === 'undefined') return;
  if (obj && typeof obj === 'object' && Object.keys(obj).length > 0) {
    localStorage.setItem(ROUTE_OVERRIDES_STORAGE_KEY, JSON.stringify(obj));
  } else {
    localStorage.removeItem(ROUTE_OVERRIDES_STORAGE_KEY);
  }
  window.dispatchEvent(new CustomEvent('routeOverridesUpdated'));
}
