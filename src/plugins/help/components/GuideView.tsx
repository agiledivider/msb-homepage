import type { AdminViewServerProps } from 'payload'
import { siteOrigin } from '@/lib/requestSecurity'
import { GUIDE_TITLE, guideChapters } from '@/plugins/mcp/guide'
import { GUIDE_PATH, HELP_PATH } from '../videos'
import { GuideText } from './GuideText'
import { HelpPage } from './HelpPage'

/** /admin/hilfe/ki-leitfaden (S5.20): the guide every member's AI gets, to read only. */
export function GuideView(props: AdminViewServerProps) {
  const { admin } = props.initPageResult.req.payload.config.routes
  return (
    <HelpPage {...props} path={GUIDE_PATH}>
      <p className="msb-help__back">
        <a href={`${admin}${HELP_PATH}`}>← Hilfe</a>
      </p>
      <h1>{GUIDE_TITLE}</h1>
      <p>
        Das liest jede KI, die mit dem CMS verbunden ist, bevor sie etwas schreibt. Änderungen kommen mit einem Update
        der Website: Fehlt etwas oder stimmt etwas nicht, sag dem Website-Team Bescheid.
      </p>
      <GuideText chapters={guideChapters(siteOrigin(process.env))} />
    </HelpPage>
  )
}
