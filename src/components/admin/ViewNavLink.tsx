'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

/** Sidebar link to a view of our own: Payload's `nav__link` markup, marked active on its page like the other entries. */
export function ViewNavLink({ id, href, label }: { id: string; href: string; label: string }) {
  const active = usePathname() === href
  return (
    <Link href={href} id={id} className="nav__link" aria-current={active ? 'page' : undefined}>
      {active ? <div className="nav__link-indicator" /> : null}
      <span className="nav__link-label">{label}</span>
    </Link>
  )
}
