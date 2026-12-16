import type { Metadata } from 'next'
import Image from 'next/image'
import Link from 'next/link'
import { ArrowRight, ArrowUpRight, Calendar, CheckCircle2, FileText, Folder, Layers, Lock, Mail, MessageSquare } from '@/components/ui/icons'
import { LandingThemeToggle } from '@/components/layout/landing-theme-toggle'
import styles from './portal-landing.module.css'

const description = 'Netgain Portal is the workspace for Netgain Studio clients and team members to manage projects, files, quotations, agreements, invoices, and meetings.'

export const metadata: Metadata = {
  description,
  alternates: { canonical: '/' },
}

const navigation = [
  { href: '#features', label: 'Workspace' },
  { href: '#purpose', label: 'Google integration' },
  { href: '#support', label: 'Help' },
]

const documents = [
  { title: 'Project quotation', type: 'Quotation', status: 'Approved', icon: FileText },
  { title: 'Scope of work', type: 'Project document', status: 'Ready to review', icon: Layers },
  { title: 'Advance invoice', type: 'Invoice', status: 'Payment due', icon: FileText },
]

const features = [
  { title: 'Know what’s next', description: 'Follow project milestones, see what’s in review, and keep updates in one place.', icon: Layers, label: 'Projects' },
  { title: 'Review and respond', description: 'Find shared quotations, scopes of work, and agreements when it’s time to review them.', icon: FileText, label: 'Documents' },
  { title: 'Stay on top of billing', description: 'Open invoices and see what’s due without searching through email.', icon: CheckCircle2, label: 'Billing' },
]

function Brand() {
  return (
    <Link href="/" prefetch={false} className={styles.brand}>
      <span className={styles.logo}><Image src="/icon-72.png" alt="" width={26} height={26} unoptimized /></span>
      <span>Netgain <span className={styles.brandSecondary}>Portal</span></span>
    </Link>
  )
}

function WorkspacePreview() {
  return (
    <figure className={styles.showcase} aria-label="Sample client workspace">
      <div className={styles.canvas}>
        <div className={styles.preview}>
          <div className={styles.previewHeader}>
            <span className={styles.previewMark}><Layers size={16} aria-hidden="true" /></span>
            <span>Client workspace</span>
            <span className={styles.sample}>Sample project</span>
          </div>
          <div className={styles.previewBody}>
            <div className={styles.previewTitle}>
              <div><span className={styles.eyebrow}>PROJECT OVERVIEW</span><p>Website launch</p></div>
              <span className={styles.liveTag}><span />In progress</span>
            </div>
            <ol className={styles.steps} aria-label="Example project milestones">
              <li data-state="done">Discovery</li>
              <li data-state="current">Design</li>
              <li>Launch</li>
            </ol>
            <div className={styles.previewSection}><span>Recent documents</span><span>03</span></div>
            <ul className={styles.rows}>
              {documents.map(({ title, type, status, icon: Icon }) => (
                <li key={title}>
                  <span className={styles.rowIcon}><Icon size={16} aria-hidden="true" /></span>
                  <span className={styles.rowName}><strong>{title}</strong><small>{type}</small></span>
                  <span className={styles.rowStatus}>{status}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
      <figcaption><span /><span>Client workspace preview</span><span>Example data only</span></figcaption>
    </figure>
  )
}

export default function Homepage() {
  return (
    <div className={styles.landing}>
      <a className={styles.skip} href="#content">Skip to content</a>
      <header className={styles.header}>
        <div className={styles.shell + ' ' + styles.headerInner}>
          <Brand />
          <nav aria-label="Primary" className={styles.nav}>
            {navigation.map(({ href, label }) => <a key={href} href={href}>{label}</a>)}
          </nav>
          <div className={styles.headerActions}>
            <LandingThemeToggle />
            <Link href="/client/login" prefetch={false} className={styles.headerSignIn}>Sign in <ArrowUpRight size={15} aria-hidden="true" /></Link>
          </div>
        </div>
      </header>

      <main id="content" tabIndex={-1}>
        <section id="overview" className={styles.shell + ' ' + styles.hero} aria-labelledby="hero-title">
          <div className={styles.heroCopy}>
            <span className={styles.kicker}><span /> NETGAIN STUDIO CLIENT PORTAL</span>
            <h1 id="hero-title">Your projects.<br /> <span>In clear view.</span></h1>
            <p>See where your project stands, find the latest files, and review documents and invoices from Netgain Studio. One place, without the back-and-forth.</p>
            <div id="login-section" className={styles.actions}>
              <Link className={styles.primary} href="/client/login" prefetch={false}>Sign in to client portal <ArrowRight size={19} aria-hidden="true" /></Link>
              <a className={styles.secondary} href="#features">Explore the workspace</a>
            </div>
            <div className={styles.access}><Lock size={15} aria-hidden="true" /> For Netgain clients and team members. <Link href="/login" prefetch={false}>Staff sign-in <ArrowUpRight size={13} aria-hidden="true" /></Link></div>
          </div>
          <WorkspacePreview />
        </section>

        <section id="features" className={styles.featureBand} aria-labelledby="features-title">
          <div className={styles.shell}>
            <div className={styles.sectionHeading}>
              <span className={styles.eyebrow}>THE CLIENT WORKSPACE</span>
              <h2 id="features-title">Less chasing. More clarity.</h2>
            </div>
            <div className={styles.featureGrid}>
              {features.map(({ title, description, icon: Icon, label }) => (
                <article className={styles.feature} key={label}>
                  <div className={styles.featureTop}><span className={styles.featureIcon}><Icon size={21} aria-hidden="true" /></span><span>{label}</span></div>
                  <h3>{title}</h3>
                  <p>{description}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section id="purpose" className={styles.shell + ' ' + styles.integration} aria-labelledby="google-title">
          <div className={styles.sectionHeading}>
            <span className={styles.eyebrow}>OPTIONAL CONNECTIONS</span>
            <h2 id="google-title">Works with Google Workspace.</h2>
            <p>Connect a Google account when you need it. You don’t need to connect Drive or Calendar to sign in with your portal credentials.</p>
            <div className={styles.policyLinks}><Link href="/privacy" prefetch={false}>Privacy policy <ArrowUpRight size={14} aria-hidden="true" /></Link><Link href="/terms" prefetch={false}>Terms of service <ArrowUpRight size={14} aria-hidden="true" /></Link></div>
          </div>
          <div className={styles.integrationList}>
            <div><span className={styles.featureIcon}><Folder size={21} aria-hidden="true" /></span><div><h3>Google Drive</h3><p>Access files in linked project folders.</p></div></div>
            <div><span className={styles.featureIcon}><Calendar size={21} aria-hidden="true" /></span><div><h3>Google Calendar</h3><p>Create meetings and sync meeting schedules with a connected calendar.</p></div></div>
          </div>
        </section>

        <section id="support" className={styles.shell + ' ' + styles.support} aria-labelledby="support-title">
          <div className={styles.supportPanel}>
            <span className={styles.featureIcon}><MessageSquare size={22} aria-hidden="true" /></span>
            <div><h2 id="support-title">Need help getting in?</h2><p>Ask Netgain Studio for access or help signing in.</p></div>
            <a className={styles.secondary} href="mailto:mail.netgain@gmail.com"><Mail size={16} aria-hidden="true" /> Contact support</a>
          </div>
        </section>
      </main>

      <footer className={styles.footer}>
        <div className={styles.shell + ' ' + styles.footerInner}>
          <div><Brand /><p>A workspace by Netgain Studio.</p></div>
          <nav aria-label="Footer" className={styles.footerLinks}>
            <Link href="/privacy" prefetch={false}>Privacy policy</Link>
            <Link href="/terms" prefetch={false}>Terms of service</Link>
            <Link href="/login" prefetch={false}>Staff sign-in</Link>
          </nav>
        </div>
      </footer>
    </div>
  )
}
