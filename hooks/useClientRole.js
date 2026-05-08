'use client';

import { useEffect, useState } from 'react';

export default function useClientRole() {
  const [role, setRole] = useState('');
  const [isRoleReady, setIsRoleReady] = useState(false);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setRole(localStorage.getItem('role') || '');
    }
    setIsRoleReady(true);
  }, []);

  return { role, isRoleReady };
}
