# Claude in the CMS (MCP)

Editors let Claude create and update blog posts, events and pages, for example
from a flyer, a mail or notes. Claude works with the editor's own CMS rights and
**only writes drafts**: nothing goes live until the editor submits it and a
reviewer approves it in the CMS, as with any other draft.

## For editors

1. In the CMS, open **Verwaltung → KI-Zugänge → Neu**, give the key a name
   (e.g. "Claude Laptop"), click **Neuen API-Schlüssel generieren**, copy the key and save.
   Reading, creating and changing are allowed by default; untick what you don't want
   Claude to do. The same steps as a video: **Hilfe** in the CMS sidebar.
2. Connect Claude to `https://<CMS address>/api/mcp` with the header
   `Authorization: Bearer <key>`:
   - **Claude Code:**
     `claude mcp add --transport http msb-cms https://<CMS address>/api/mcp --header "Authorization: Bearer <key>"`
   - **Claude Desktop:** in `claude_desktop_config.json` under `mcpServers`:
     ```json
     "msb-cms": {
       "command": "npx",
       "args": ["-y", "mcp-remote", "https://<CMS address>/api/mcp",
                "--header", "Authorization: Bearer ${MSB_CMS_KEY}"],
       "env": { "MSB_CMS_KEY": "<key>" }
     }
     ```
3. Ask, e.g. "Leg aus diesem Flyer einen Termin an: …". Claude answers with the
   draft it created. Open it in the CMS, check it, and submit it for review.

   Before it writes, the AI fetches the Verein's guide by itself (see "The guide").

4. **Images:** Claude Code users just name a file on their computer; nothing to
   install except Node.js. Everyone else uploads the photo under **Medien → Neu erstellen** and tells the AI
   the file name. For an image already on the web, its address is enough (up to 10 MB).

The key acts as you. Treat it like a password: don't share it, and delete it
under KI-Zugänge if a device is lost.

## The guide (KI-Leitfaden)

Every connected AI gets the same editorial guide from the tool
`redaktionsLeitfaden`: fixed rules, how we write, which image fits where, dates,
workshops, and what every field is for. People read the same text in the CMS under
**Hilfe → KI-Leitfaden** (CMS login needed, read-only). It lives in the code
(`src/plugins/mcp/guide/`), so a change comes with a website update; nobody has to
change anything on their side.

## What Claude can and can't do

| Can | Can't |
|---|---|
| find, create and update blog posts, events and pages, as far as your own role allows | publish, approve, submit for review or delete anything |
| find media and attach existing images by ID | change or delete existing media |
| upload images (JPEG, PNG, GIF, WebP) and PDFs up to 10 MB, from a public https URL or as base64 content | upload SVG or other file types |
| | change settings, users, roles, folders |
| show a blog post or event as it would go live (homepage hero + its own page) via a 15-minute preview link | preview pages |

- Everything Claude writes is a **draft**: on a new document it's the only
  version; on a live page it's a new draft version next to the live one, which
  stays online unchanged.
- "Erstellt von" shows the key's owner; review fields can't be set by Claude.
- **Workshops:** when Claude saves a post, event or series without a workshop, the
  answer reminds it to check them. Leaving it empty is allowed. A date of a series
  is only reminded about when its series has workshops.
- **Uploads are public right away** (media has no drafts) and carry the
  "Von Claude hochgeladen" marker, also as a column in the media list. The static
  site only copies a file once a published post or event uses it.
- **AI images:** pass `aiLabel: "generated"` (or `"edited"` for an AI-changed
  photo) on upload. The site draws the styleguide's KI label over the visible
  corner of every crop; don't bake a label into the file. Editors set it in the
  media sidebar ("KI-Kennzeichen").
- **People on photos (S1.10):** every image upload needs `people: "none"` (no
  recognisable person) or `"consent"` (the people shown agreed, with the website
  named; parents for children). Without it the upload is refused. Claude asks the
  editor rather than guessing. Editors answer in the media sidebar ("Personen auf
  dem Bild"); older photos show "Noch nicht geklärt" until someone answers.
- An image dropped into a chat can't be uploaded as a file: Claude sees the
  picture, not its bytes. Name the file or use the media library (step 4). MCP's own
  file uploads don't work for connectors members add themselves (checked
  2026-12-25, S5.21).
- Without a valid key the endpoint answers 401.
- **Preview links** (`previewLink`) need no login and work for anyone who has
  the link, for 15 minutes, and show only that one post or event. They aren't
  indexed and don't leak via Referer.

## How it works (for developers)

- `@payloadcms/plugin-mcp` (`src/plugins/mcp/index.ts`) serves `/api/mcp`.
  Keys live in `payload-mcp-api-keys`, each bound to the user who created it.
- The guide is text in `src/plugins/mcp/guide/`: `rules.ts` (always applies),
  `editorial.ts` (how we write), `fields.ts` (every field an AI can write, page
  blocks included, and `NOT_FOR_AI` with reasons). `format.ts` turns it into the
  tool's Markdown, `src/plugins/help/components/GuideText.tsx` into the CMS page.
  Tone and picture rules come from the public styleguide (chapters "Bildsprache"
  and "Sprache"); when they change there, update `editorial.ts`.
  **A new or changed field needs its line there:**
  `tests/integration/mcp-guide-fields.test.ts` compares it with the real config and
  names what is missing.
- An AI learns about the guide from the server instructions (`instructions.ts`;
  Claude Code cuts them at 4,096 characters, some clients drop them) and from the
  description of every write tool.
- The workshop reminder (`workshopReminder.ts`) uses the plugin's `overrideResponse`.
  The plugin calls it after finds and errors too, so it checks the answer's first
  words; `mcp.test.ts` notices if an update changes them.
- `overrideAuth` reloads the key's user with roles and permissions; the plugin
  loads it without them, which would fail every RBAC check.
- `mcpDraftOnly` (editorial plugin, `beforeOperation`) forces Payload's `draft`
  flag and drops review fields for every request with `payloadAPI === 'MCP'`.
- `requireCmsUserByDefault` (`src/access/requireCmsUser.ts`): every access rule a
  collection or global leaves unset means "a real CMS user", so a key can never
  count as logged in on REST. In Payload 3.93 a raw key doesn't authenticate REST
  at all; this is the second layer.
- `uploadMedia` (`src/plugins/mcp/uploadMedia.ts`) is a custom MCP tool: the
  file type comes from the file's bytes (`mediaFile.ts`), never from the name.
  URLs go through `fetchPublicFile.ts`: https on port 443 only, every resolved
  address must be public (checked in the connection's own DNS lookup, so DNS
  rebinding can't slip through), max 3 redirects, 10 MB, 15 s.
- `pnpm media:upload <file> --to staging|live --alt "…"` (`scripts/media-upload.ts`) calls the same
  `uploadMedia` tool from the command line, for local files too large to send as
  base64 through a chat. It shrinks images to 1600 px first. `--to` has no
  default, because uploads are public right away. Needs `MSB_MCP_URL` (staging) or
  `MSB_MCP_URL_LIVE` (live) and `MSB_CMS_TOKEN` in `.env` (since 2026-11-26; one
  key variable since 2026-12-13, two sites since 2026-12-24). Keep the Claude
  Code connectors on the same key variable (e.g. a
  `headersHelper` that reads `MSB_CMS_TOKEN` from `.env`), so a renewed key is
  entered once.
- `public/skill/msb-cms-bilder/` is served as plain files. The guide tells an AI
  that can run commands to fetch `upload.mjs` fresh from the CMS each time and run
  it; before S5.20 members installed the folder as a skill. The script has no
  dependencies, reads address and key from the member's Claude Code
  connection (`~/.claude.json`) and calls `uploadMedia`. Copies installed earlier
  don't update themselves: keep the tool's arguments compatible. Tests:
  `tests/unit/skill-upload.test.ts`.
- Deleting a user deletes their keys first (the plugin's `user_id` is NOT NULL
  with `ON DELETE set null`, which otherwise blocks the delete).
- `previewLink` (`src/plugins/mcp/previewLink.ts`) signs a token (HMAC with a
  key derived from the Payload secret, 15 min, `src/lib/previewToken.ts`) for
  one blog post or event the key owner can read. `/preview/link?t=…` renders
  hero + article via `findByPreviewToken` in `publicData.ts`. It deliberately
  does **not** enable Next draft mode: that cookie would show every draft.
- Tests: `tests/integration/mcp.test.ts` drives the real endpoint handler;
  `tests/unit/preview-token.test.ts` covers forged/expired tokens.

**Known gap:** roles follow Kanidm only at login. A key keeps working with the
roles its owner had at their last login, even after Kanidm removed them. To cut
someone off, follow "Removing someone right away" in `DEPLOY.md` (deleting their CMS
account also deletes their keys).
