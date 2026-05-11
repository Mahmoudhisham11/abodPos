'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { canAccessRoute, readRouteOverridesClient } from '@/lib/routeAccess';

/**
 * @param {string} [forPath] — إن وُجد يُستخدم بدل مسار الصفحة الحالي
 */
export default function useRoutePermission(forPath) {
  const pathnameFromRouter = usePathname();
  const path = forPath ?? pathnameFromRouter;
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const bump = () => setVersion((v) => v + 1);
    if (typeof window === 'undefined') return undefined;
    window.addEventListener('routeOverridesUpdated', bump);
    return () => window.removeEventListener('routeOverridesUpdated', bump);
  }, []);

  void version;

  const role = typeof window !== 'undefined' ? localStorage.getItem('role') || '' : '';
  const overrides = readRouteOverridesClient();
  return canAccessRoute(role, path, overrides);
}
