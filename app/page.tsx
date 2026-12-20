import type { Metadata } from 'next'
import Image from 'next/image'
import Link from 'next/link'
import {
  ArrowRight,
  ArrowUpRight,
  BellRing,
  Calendar,
  FileSignature,
  FileText,
  Folder,
  Layers,
  Mail,
  Maximize2,
  MessageSquare,
  Receipt,
  Smartphone,
} from '@/components/ui/icons'
import { LandingThemeToggle } from '@/components/layout/landing-theme-toggle'
import { InstallAppButton, MobileInstallHubCard } from '@/components/pwa/install-app-experience'
import styles from './portal-landing.module.css'

const description =
  'Netgain Portal is the client workspace for Netgain Studio clients to track project milestones, review and sign quotations and SOWs, pay invoices, and stay updated on desktop or mobile.'

export const metadata: Metadata = {
  description,
  alternates: { canonical: '/' },
}

const navigation = [
  { href: '#features', label: 'Workspace' },
  { href: '#mobile-app', label: 'Mobile app' },
  { href: '#purpose', label: 'Integrations' },
  { href: '#support', label: 'Help' },
]

const documents = [
  { title: 'Project quotation', type: 'Quotation', status: 'Approved', icon: FileText },
  { title: 'Scope of work', type: 'Agreement', status: 'Ready to review', icon: FileSignature },
  { title: 'Advance invoice', type: 'Invoice', status: 'Payment due', icon: Receipt },
]

const mobileHighlights = [
  { label: 'Home screen icon', icon: Smartphone },
  { label: 'Full-screen app view', icon: Maximize2 },
  { label: 'Push alerts for approvals', icon: BellRing },
  { label: '1-tap invoice & file access', icon: Receipt },
]

const capabilities = [
  {
    index: '01',
    label: 'Projects',
    title: 'Projects & Milestones',
    description: 'Follow discovery, design, tasks, and deliverable approvals in real time.',
    icon: Layers,
  },
  {
    index: '02',
    label: 'Agreements',
    title: 'Quotations, SOWs & E-Sign',
    description: 'Review shared proposals, scopes of work, and sign agreements digitally.',
    icon: FileSignature,
  },
  {
    index: '03',
    label: 'Billing',
    title: 'Invoices & Payments',
    description: 'View billing history, download PDFs, and settle pending invoices cleanly.',
    icon: Receipt,
  },
  {
    index: '04',
    label: 'Support',
    title: 'Meetings & Support',
    description: 'Book or join scheduled sessions and raise support tickets with your studio team.',
    icon: Calendar,
  },
]

function Brand() {
  return (
    <Link href="/" prefetch={false} className={styles.brand}>
      <span className={styles.logo}>
        <Image src="/icon-72.png" alt="" width={26} height={26} unoptimized />
      </span>
      <span>
        Netgain <span className={styles.brandSecondary}>Portal</span>
      </span>
    </Link>
  )
}

function WorkspacePreview() {
  return (
    <figure className={styles.showcase} aria-label="Sample client workspace on desktop and mobile">
      <div className={styles.canvas}>
        <div className={styles.deviceStage}>
          <div className={styles.preview}>
            <div className={styles.previewHeader}>
              <span className={styles.previewMark}>
                <Layers size={15} aria-hidden="true" />
              </span>
              <span>Client workspace</span>
              <span className={styles.sample}>Sample project</span>
            </div>
            <div className={styles.previewBody}>
              <div className={styles.previewTitle}>
                <div>
                  <span className={styles.eyebrow}>PROJECT OVERVIEW</span>
                  <p>Website launch</p>
                </div>
                <span className={styles.liveTag}>
                  <span />
                  In progress
                </span>
              </div>
              <ol className={styles.steps} aria-label="Example project milestones">
                <li data-state="done">Discovery</li>
                <li data-state="current">Design</li>
                <li>Launch</li>
              </ol>
              <div className={styles.previewSection}>
                <span>Recent documents</span>
                <span>03</span>
              </div>
              <ul className={styles.rows}>
                {documents.map(({ title, type, status, icon: Icon }) => (
                  <li key={title}>
                    <span className={styles.rowIcon}>
                      <Icon size={15} aria-hidden="true" />
                    </span>
                    <span className={styles.rowName}>
                      <strong>{title}</strong>
                      <small>{type}</small>
                    </span>
                    <span className={styles.rowStatus}>{status}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className={styles.phoneFrame} aria-hidden="true">
            <div className={styles.phoneBezel}>
              <div className={styles.phoneNotch} />
              <div className={styles.phoneTopBar}>
                <span className={styles.phoneAppTitle}>
                  <Image src="/icon-72.png" alt="" width={16} height={16} unoptimized />
                  <span>Netgain</span>
                </span>
                <span className={styles.phoneBadge}>Mobile</span>
              </div>

              <div className={styles.phoneAlert}>
                <span className={styles.phoneAlertIcon}>
                  <BellRing size={12} aria-hidden="true" />
                </span>
                <div>
                  <strong>Invoice #INV-204 ready for review</strong>
                  <span>Tap to view PDF &amp; pay</span>
                </div>
              </div>

              <div className={styles.phoneCard}>
                <div className={styles.phoneCardHead}>
                  <span>Website launch</span>
                  <span>62%</span>
                </div>
                <div className={styles.phoneProgress}>
                  <span />
                </div>
                <div className={styles.phoneMeta}>
                  <span>Phase: Design</span>
                  <span>2 items pending</span>
                </div>
              </div>

              <div className={styles.phoneActions}>
                <span>Sign SOW</span>
                <span>Pay invoice</span>
              </div>
            </div>
          </div>
        </div>
      </div>
      <figcaption>
        <span />
        <span>Desktop &amp; mobile client workspace preview</span>
        <span>Example data only</span>
      </figcaption>
    </figure>
  )
}

export default function Homepage() {
  return (
    <div className={styles.landing}>
      <a className={styles.skip} href="#content">
        Skip to content
      </a>

      <header className={styles.header}>
        <div className={`${styles.shell} ${styles.headerInner}`}>
          <Brand />
          <nav aria-label="Primary" className={styles.nav}>
            {navigation.map(({ href, label }) => (
              <a key={href} href={href}>
                {label}
              </a>
            ))}
          </nav>
          <div className={styles.headerActions}>
            <LandingThemeToggle />
            <Link href="/client/login" prefetch={false} className={styles.headerSignIn}>
              Client sign in <ArrowUpRight size={15} aria-hidden="true" />
            </Link>
          </div>
        </div>
      </header>

      <main id="content" tabIndex={-1}>
        <section id="overview" className={`${styles.shell} ${styles.hero}`} aria-labelledby="hero-title">
          <div className={styles.heroCopy}>
            <span className={styles.kicker}>
              <span />
              CLIENT WORKSPACE · WEB &amp; MOBILE
            </span>
            <h1 id="hero-title">
              Your projects.
              <br />
              <span>In clear view.</span>
            </h1>
            <p>
              Track active milestones, review and sign quotations and SOWs, settle invoices, and stay updated from
              desktop or directly on your phone.
            </p>
            <div id="login-section" className={styles.actions}>
              <Link className={styles.primary} href="/client/login" prefetch={false}>
                Sign in to client portal <ArrowRight size={18} aria-hidden="true" />
              </Link>
              <InstallAppButton className={styles.secondary} label="Download to phone" installedLabel="Installed on device" />
            </div>
            <div className={styles.access}>
              <Smartphone size={14} aria-hidden="true" />
              <span>Works on iOS, Android &amp; desktop browsers · Direct client access</span>
            </div>
          </div>
          <WorkspacePreview />
        </section>

        <section id="mobile-app" className={styles.mobileBand} aria-labelledby="mobile-app-title">
          <div className={styles.shell}>
            <div className={styles.mobileHeader}>
              <div className={styles.sectionHeading}>
                <span className={styles.eyebrow}>INSTALL ON YOUR PHONE</span>
                <h2 id="mobile-app-title">Keep your workspace in your pocket.</h2>
                <p>
                  Netgain Portal installs straight from Chrome or Safari — no App Store download required — giving you a
                  home-screen icon, full-screen view, and instant push notifications when documents or invoices arrive.
                </p>
              </div>
              <ul className={styles.mobilePills} aria-label="Mobile app highlights">
                {mobileHighlights.map(({ label, icon: Icon }) => (
                  <li key={label}>
                    <span className={styles.mobilePillIcon}>
                      <Icon size={15} aria-hidden="true" />
                    </span>
                    <span>{label}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className={styles.mobileHubWrap}>
              <MobileInstallHubCard />
            </div>
          </div>
        </section>

        <section id="features" className={styles.featureBand} aria-labelledby="features-title">
          <div className={styles.shell}>
            <div className={styles.sectionHeading}>
              <span className={styles.eyebrow}>WHAT YOU CAN DO</span>
              <h2 id="features-title">Everything your project needs, without the email threads.</h2>
            </div>
            <div className={styles.featureGrid}>
              {capabilities.map(({ index, label, title, description: cardDesc, icon: Icon }) => (
                <article className={styles.feature} key={index}>
                  <div className={styles.featureTop}>
                    <span className={styles.featureIcon}>
                      <Icon size={20} aria-hidden="true" />
                    </span>
                    <span className={styles.featureIndex}>
                      {index} · {label.toUpperCase()}
                    </span>
                  </div>
                  <h3>{title}</h3>
                  <p>{cardDesc}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section id="purpose" className={`${styles.shell} ${styles.integration}`} aria-labelledby="google-title">
          <div className={styles.sectionHeading}>
            <span className={styles.eyebrow}>OPTIONAL CONNECTIONS</span>
            <h2 id="google-title">Works with Google Workspace.</h2>
            <p>
              Connect a Google account when you need it. You don’t need to connect Drive or Calendar to sign in with
              your client portal credentials.
            </p>
            <div className={styles.policyLinks}>
              <Link href="/privacy" prefetch={false}>
                Privacy policy <ArrowUpRight size={14} aria-hidden="true" />
              </Link>
              <Link href="/terms" prefetch={false}>
                Terms of service <ArrowUpRight size={14} aria-hidden="true" />
              </Link>
            </div>
          </div>
          <div className={styles.integrationList}>
            <div>
              <span className={styles.featureIcon}>
                <Folder size={20} aria-hidden="true" />
              </span>
              <div>
                <h3>Google Drive</h3>
                <p>Access files in linked project folders.</p>
              </div>
            </div>
            <div>
              <span className={styles.featureIcon}>
                <Calendar size={20} aria-hidden="true" />
              </span>
              <div>
                <h3>Google Calendar</h3>
                <p>Create meetings and sync meeting schedules with a connected calendar.</p>
              </div>
            </div>
          </div>
        </section>

        <section id="support" className={`${styles.shell} ${styles.support}`} aria-labelledby="support-title">
          <div className={styles.supportPanel}>
            <span className={styles.featureIcon}>
              <MessageSquare size={21} aria-hidden="true" />
            </span>
            <div>
              <h2 id="support-title">Need help getting in?</h2>
              <p>Ask Netgain Studio for client access or help signing in.</p>
            </div>
            <a className={styles.secondary} href="mailto:mail.netgain@gmail.com">
              <Mail size={16} aria-hidden="true" /> Contact support
            </a>
          </div>
        </section>
      </main>

      <footer className={styles.footer}>
        <div className={`${styles.shell} ${styles.footerInner}`}>
          <div>
            <Brand />
            <p>Client workspace by Netgain Studio.</p>
          </div>
          <nav aria-label="Footer" className={styles.footerLinks}>
            <Link href="/privacy" prefetch={false}>
              Privacy policy
            </Link>
            <Link href="/terms" prefetch={false}>
              Terms of service
            </Link>
            <Link href="/client/login" prefetch={false}>
              Client sign-in
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  )
}
