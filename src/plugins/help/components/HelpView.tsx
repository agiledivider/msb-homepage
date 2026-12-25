import type { AdminViewServerProps } from 'payload'
import { siteOrigin } from '@/lib/requestSecurity'
import { GUIDE_PATH, HELP_PATH, HELP_VIDEOS } from '../videos'
import { HelpPage } from './HelpPage'
import { HelpVideoPlayer } from './HelpVideoPlayer'

const desktopConfig = (url: string) =>
  JSON.stringify(
    {
      mcpServers: {
        'msb-cms': {
          command: 'npx',
          // biome-ignore lint/suspicious/noTemplateCurlyInString: mcp-remote fills it in from `env`
          args: ['-y', 'mcp-remote', url, '--header', 'Authorization: Bearer ${MSB_CMS_KEY}'],
          env: { MSB_CMS_KEY: 'DEIN-SCHLÜSSEL' },
        },
      },
    },
    null,
    2,
  )

/** /admin/hilfe (S5.44): the tutorial videos, and the lines from the KI video to copy. */
export function HelpView(props: AdminViewServerProps) {
  const { admin } = props.initPageResult.req.payload.config.routes
  const mcpUrl = `${siteOrigin(process.env)}/api/mcp`
  return (
    <HelpPage {...props} path={HELP_PATH}>
      <h1>Hilfe</h1>
      {HELP_VIDEOS.map((v) => (
        <HelpVideoPlayer key={v.id} video={v} />
      ))}
      <section>
        <h2>Zum Kopieren: Claude verbinden</h2>
        <p>
          Setze statt DEIN-SCHLÜSSEL den Schlüssel aus{' '}
          <a href={`${admin}/collections/payload-mcp-api-keys`}>KI-Zugänge</a> ein. Behandle ihn wie ein Passwort.
        </p>
        <h3>Claude Desktop (claude_desktop_config.json, braucht Node.js)</h3>
        <pre>{desktopConfig(mcpUrl)}</pre>
        <h3>Claude Code</h3>
        <pre>{`claude mcp add --transport http msb-cms ${mcpUrl} --header "Authorization: Bearer DEIN-SCHLÜSSEL"`}</pre>
        <p>
          Mehr musst du nicht einrichten. Wie wir schreiben, welche Bilder passen und was in welches Feld gehört, holt
          sich deine KI selbst aus dem CMS. Du kannst es im <a href={`${admin}${GUIDE_PATH}`}>KI-Leitfaden</a>{' '}
          nachlesen.
        </p>
      </section>
      <section id="bilder">
        <h2>Bilder mit deiner KI hochladen</h2>
        <h3>Claude Code</h3>
        <p>
          Nenn einfach die Datei: „Nimm lampe.jpg aus meinen Downloads als Titelbild für den Beitrag über den
          Reparaturabend.“ Claude holt sich das Werkzeug dafür aus dem CMS, verkleinert das Bild, lädt es hoch und setzt
          es in den Entwurf ein. Vorher fragt es, ob Personen zu erkennen sind. Auf dem Rechner muss Node.js installiert
          sein. Einen Skill brauchst du nicht mehr; hast du ihn schon, funktioniert er weiter.
        </p>
        <h3>Claude Desktop, Handy und andere KIs</h3>
        <p>
          Lade das Bild selbst <a href={`${admin}/collections/media/create`}>in die Mediathek</a> hoch und nenn deiner
          KI den Dateinamen. Ein Bild nur in den Chat zu ziehen reicht nicht: Die KI sieht es, kann es aber nicht ins
          CMS übernehmen.
        </p>
        <p>
          Steht das Bild schon öffentlich im Netz, genügt überall die Adresse. Nimm nur Bilder, die wir verwenden
          dürfen. Hochgeladene Bilder sind sofort öffentlich erreichbar, auch wenn der Beitrag noch ein Entwurf ist.
        </p>
      </section>
    </HelpPage>
  )
}
