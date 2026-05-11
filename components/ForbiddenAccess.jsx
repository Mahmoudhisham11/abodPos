'use client';

import Topbar from '@/components/Dashboard/Topbar';
import Sidebar from '@/components/Dashboard/Sidebar';

const pageStyles = {
  container: {
    minHeight: '100vh',
    background: 'var(--background)'
  },
  content: {
    display: 'flex'
  },
  main: {
    flex: 1,
    padding: '24px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center'
  },
  card: {
    width: '100%',
    maxWidth: '520px',
    background: 'var(--card)',
    borderRadius: 'var(--radius-lg)',
    boxShadow: 'var(--shadow-card)',
    border: '1px solid var(--border)',
    padding: '28px',
    textAlign: 'center'
  },
  title: {
    margin: 0,
    fontSize: '28px',
    fontWeight: 800,
    color: 'var(--danger)'
  },
  description: {
    marginTop: '12px',
    marginBottom: 0,
    color: 'var(--text-secondary)',
    fontSize: '16px'
  }
};

export default function ForbiddenAccess() {
  return (
    <div style={pageStyles.container}>
      <Topbar />
      <div style={pageStyles.content}>
        <Sidebar />
        <main style={pageStyles.main}>
          <section style={pageStyles.card}>
            <h1 style={pageStyles.title}>غير مصرح</h1>
            <p style={pageStyles.description}>ليس لديك صلاحية للوصول لهذه الصفحة</p>
          </section>
        </main>
      </div>
    </div>
  );
}
