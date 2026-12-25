import { DefaultTemplate } from '@payloadcms/next/templates'
import { Gutter } from '@payloadcms/ui'
import { redirect } from 'next/navigation'
import type { AdminViewServerProps } from 'payload'
import { isCmsUser } from '@/access/admin'
import { siteOrigin } from '@/lib/requestSecurity'
import { HELP_PATH, HELP_VIDEOS } from '../videos'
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

/** Claude Code installs the skill itself, so it works the same on every system. */
const skillPrompt = (origin: string) =>
  ['SKILL.md', 'upload.mjs'].reduce(
    (text, file) => `${text}\n${origin}/skill/msb-cms-bilder/${file}`,
    'Lade diese zwei Dateien unverändert herunter und leg sie in den Ordner ~/.claude/skills/msb-cms-bilder:',
  )

/** /admin/hilfe (S5.44): the tutorial videos, and the lines from the KI video to copy. */
export function HelpView({ initPageResult, params, searchParams }: AdminViewServerProps) {
  const { req, locale, permissions, visibleEntities } = initPageResult
  const admin = req.payload.config.routes.admin
  // Payload doesn't guard custom views: without a CMS login, go to the login page and come back.
  if (!isCmsUser(req.user)) redirect(`${admin}/login?redirect=${encodeURIComponent(`${admin}${HELP_PATH}`)}`)

  const mcpUrl = `${siteOrigin(process.env)}/api/mcp`
  return (
    <DefaultTemplate
      i18n={req.i18n}
      locale={locale}
      params={params}
      payload={req.payload}
      permissions={permissions}
      searchParams={searchParams}
      user={req.user ?? undefined}
      visibleEntities={visibleEntities}
    >
      <Gutter>
        <div className="msb-help">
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
          </section>
          <section id="bilder">
            <h2>Bilder mit deiner KI hochladen</h2>
            <h3>Claude Code</h3>
            <p>Einmal den Skill für Bilder installieren. Kopier dazu diesen Satz in Claude Code (braucht Node.js):</p>
            <pre>{skillPrompt(siteOrigin(process.env))}</pre>
            <p>
              Starte Claude Code danach neu. Ab dann nennst du einfach die Datei: „Nimm lampe.jpg aus meinen Downloads
              als Titelbild für den Beitrag über den Reparaturabend.“ Claude verkleinert das Bild, lädt es hoch und
              setzt es in den Entwurf ein. Vorher fragt es, ob Personen zu erkennen sind.
            </p>
            <h3>Claude Desktop, Handy und andere KIs</h3>
            <p>
              Lade das Bild selbst <a href={`${admin}/collections/media/create`}>in die Mediathek</a> hoch und nenn
              deiner KI den Dateinamen. Ein Bild nur in den Chat zu ziehen reicht nicht: Die KI sieht es, kann es aber
              nicht ins CMS übernehmen.
            </p>
            <p>
              Steht das Bild schon öffentlich im Netz, genügt überall die Adresse. Nimm nur Bilder, die wir verwenden
              dürfen. Hochgeladene Bilder sind sofort öffentlich erreichbar, auch wenn der Beitrag noch ein Entwurf ist.
            </p>
          </section>
        </div>
      </Gutter>
    </DefaultTemplate>
  )
}
