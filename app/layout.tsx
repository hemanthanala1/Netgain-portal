import type { Metadata, Viewport } from 'next'
import { Plus_Jakarta_Sans, JetBrains_Mono } from 'next/font/google'
import './globals.css'
import { ThemeProvider } from '@/components/theme-provider'
import { Toaster } from '@/components/ui/sonner'

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-sans',
  display: 'swap',
})

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-mono',
  display: 'swap',
})

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
}

export const metadata: Metadata = {
  metadataBase: new URL('https://erp.netgainstudio.com'),
  applicationName: 'Netgain Portal',
  title: {
    default: 'Netgain Portal',
    template: '%s — Netgain Portal',
  },
  description: 'Netgain Portal is an all-in-one business operating platform for managing clients, quotations, invoices, projects, CRM, marketing, automation, and business operations.',
  keywords: ['Netgain Portal', 'business operating platform', 'client portal', 'CRM', 'invoices', 'project management', 'Netgain Studio'],
  authors: [{ name: 'Netgain Studio', url: 'https://netgainstudio.com' }],
  creator: 'Netgain Studio',
  publisher: 'Netgain Studio',
  icons: {
    icon: '/favicon.ico',
    apple: '/logo.png',
  },
  manifest: '/manifest.json',
  verification: {
    google: 'D7qWDNT68YGOdIE0m9ENaThUbJunjeMfJobGGDhxC58',
  },
  openGraph: {
    type: 'website',
    locale: 'en_US',
    url: 'https://erp.netgainstudio.com',
    siteName: 'Netgain Portal',
    title: 'Netgain Portal',
    description: 'Netgain Portal is an all-in-one business operating platform for managing clients, quotations, invoices, projects, CRM, marketing, automation, and business operations.',
    images: [
      {
        url: '/logo.png',
        width: 512,
        height: 512,
        alt: 'Netgain Portal',
      },
    ],
  },
  twitter: {
    card: 'summary',
    title: 'Netgain Portal',
    description: 'Netgain Portal is an all-in-one business operating platform for managing clients, quotations, invoices, projects, CRM, and operations.',
    images: ['/logo.png'],
    creator: '@netgainstudio',
  },
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${plusJakarta.variable} ${jetbrainsMono.variable}`} suppressHydrationWarning>
      <body className="font-sans antialiased">
        <ThemeProvider attribute="class" defaultTheme="light" enableSystem={false} disableTransitionOnChange>
          {children}
          <Toaster richColors closeButton position="bottom-right" />
        </ThemeProvider>
      </body>
    </html>
  )
}
