import nextCoreWebVitals from 'eslint-config-next/core-web-vitals';

const config = [
  ...nextCoreWebVitals,
  {
    // قواعد React Compiler الجديدة (eslint-plugin-react-hooks v7) — المشروع مش مفعّل فيه
    // React Compiler، والأنماط دي شغالة صح وقت التشغيل، فبتظهر كتحذيرات بدل أخطاء.
    rules: {
      'react-hooks/set-state-in-effect': 'warn',
      'react-hooks/immutability': 'warn',
      'react-hooks/preserve-manual-memoization': 'warn',
      'react-hooks/static-components': 'warn',
    },
  },
  {
    ignores: ['.next/**', 'node_modules/**', 'out/**', 'build/**'],
  },
];

export default config;
