import { berlinMoment } from '@/lib/eventTime'
import type { PlannedEntry } from '../schedule'

const PROBLEM = {
  missing: 'Nicht online gegangen: Die freigegebene Version gibt es nicht mehr. Bitte noch einmal freigeben.',
  failed: 'Nicht online gegangen. Das CMS versucht es jede Minute wieder.',
}

/** Start page: what goes online by itself and when, soonest first (S5.22). */
export function ScheduledBox({ entries }: { entries: PlannedEntry[] }) {
  return (
    <div style={{ border: '1px solid var(--theme-elevation-150)', borderRadius: 8, padding: '18px 20px' }}>
      <h2 style={{ margin: '0 0 4px', fontSize: 18 }}>Geplant</h2>
      <p style={{ margin: '0 0 12px', color: 'var(--theme-elevation-500)', fontSize: 13 }}>
        Freigegeben, geht zur angegebenen Zeit von selbst online.
      </p>
      {entries.length === 0 ? (
        <p style={{ margin: 0, fontSize: 14, color: 'var(--theme-elevation-450)' }}>Nichts geplant.</p>
      ) : (
        <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
          {entries.map((e) => (
            <li key={`${e.collection}-${e.id}`} style={{ minWidth: 0 }}>
              <a
                href={`/admin/collections/${e.collection}/${e.id}`}
                style={{
                  display: 'block',
                  color: 'var(--theme-text)',
                  textDecoration: 'none',
                  fontSize: 14,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                › {e.title}
              </a>
              <span style={{ display: 'block', fontSize: 12, color: 'var(--theme-elevation-500)', paddingLeft: 12 }}>
                {berlinMoment(e.publishAt)} · {e.collectionLabel}
                {e.replacesLive ? ' · Änderung' : ''}
              </span>
              {e.problem ? (
                <span style={{ display: 'block', fontSize: 12, color: '#c0392b', paddingLeft: 12 }}>
                  {PROBLEM[e.problem]}
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
