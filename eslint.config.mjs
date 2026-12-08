import nextVitals from 'eslint-config-next/core-web-vitals'
export default [
  ...nextVitals,
  { ignores: ['.next/**', '.next-*/**', 'node_modules/**', 'supabase/functions/**'] },
  { rules: {
    'react/no-unescaped-entities': 'off',
    'react-hooks/exhaustive-deps': 'off',
    '@next/next/no-img-element': 'off',
    '@next/next/no-page-custom-font': 'off',
    'jsx-a11y/alt-text': 'off'
  } }
]
