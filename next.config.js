/** @type {import('next').NextConfig} */
const nextConfig = {
  devIndicators: { position: 'bottom-right' },
  distDir: process.env.NEXT_BUILD_DIR || '.next',
  serverExternalPackages: ['puppeteer-core', '@sparticuz/chromium'],
  outputFileTracingIncludes: {
    '/api/**': ['./public/fonts/*.ttf', './public/icon-192.png'],
    '/api/generate-pdf': ['./node_modules/@sparticuz/chromium/bin/**'],
    '/api/document-editions': ['./node_modules/@sparticuz/chromium/bin/**'],
    '/api/document-pdf': ['./node_modules/@sparticuz/chromium/bin/**'],
    '/api/meetings/send': ['./node_modules/@sparticuz/chromium/bin/**'],
  },
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: '**.supabase.co' },
      { protocol: 'https', hostname: 'avatars.githubusercontent.com' },
    ],
  },
  async headers() {
    return [
      {
        source: '/sw.js',
        headers: [
          { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' },
          { key: 'Service-Worker-Allowed', value: '/' },
        ],
      },
      {
        source: '/manifest.json',
        headers: [
          { key: 'Content-Type', value: 'application/manifest+json; charset=utf-8' },
        ],
      },
    ]
  },
  experimental: {
    serverActions: {
      allowedOrigins: [
        'localhost:3000',
        'localhost:3001',
        'erp.netgainstudio.com',
        '*.vercel.app',
      ],
    },
  },
  // NOTE: outputFileTracing must NOT be disabled on Vercel — it is required
  // for dynamic routes (like /crm/[id]) to work correctly in production.
  // pdf-parse must run server-side only (Node.js APIs)
  webpack: (config, { isServer }) => {
    if (!isServer) {
      // Don't bundle server-only modules in the client bundle
      config.resolve.alias = {
        ...config.resolve.alias,
        canvas: false,
        'pdf-parse': false,
        'pdfjs-dist': false,
      }
    }
    return config
  },
}

// Restart triggered after installing missing dependencies
module.exports = nextConfig

