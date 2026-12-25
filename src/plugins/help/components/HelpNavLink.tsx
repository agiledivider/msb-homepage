'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

/** "Hilfe" in the admin sidebar (S5.44), Payload's `nav__link` markup. */
export function HelpNavLink() {
  const href = '/admin/hilfe'
  const active = usePathname() === href
  return (
    <Link href={href} id="nav-hilfe" className="nav__link" aria-current={active ? 'page' : undefined}>
      {active ? <div className="nav__link-indicator" /> : null}
      <span className="nav__link-label">Hilfe</span>
    </Link>
  )
}
