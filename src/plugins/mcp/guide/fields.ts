import { TITLE_MAX } from '../../../fields/title'
import { MIN_INTRO_CHARS, MIN_PAGE_WORDS } from '../../../lib/workshopSeo'
import type { GuideChapter, GuideSection } from './format'

/**
 * What an AI should know about every field it can write. A field's key is its
 * name; fields inside a group or list are named in its text in `backticks`.
 * tests/integration/mcp-guide-fields.test.ts compares this with the real config.
 */
export type FieldTexts = Record<string, string>
type Described = { title: string; intro?: string; fields: FieldTexts }

const TAG_COLORS = '`green`, `orange` oder `neutral`'
const IMAGE = 'ID aus der Mediathek (`findMedia` oder `uploadMedia`).'
const WORKSHOPS = 'Liste der IDs aus `findWorkshops`; siehe „Werkstätten zuordnen“.'
const SLUG = 'Adresse der Seite. Leer lassen: entsteht aus dem Titel. Bei Seiten, die schon online sind, nie ändern.'
const PUBLISHED_AT =
  'Ab wann der Eintrag online ist, in UTC: 8 Uhr in Deutschland ist im Winter `2027-01-14T07:00:00.000Z`, im Sommer `2027-07-14T06:00:00.000Z`. Nur eintragen, wenn die Person einen Zeitpunkt nennt; er gilt erst nach der Freigabe. Leer lassen: geht nach der Freigabe sofort online. Bei Einträgen, die schon online sind, sagt ein Datum in der Zukunft, wann die Änderung erscheint.'
const RICH_TEXT = 'Aufbau siehe „Formatierter Text“.'

export const COLLECTION_FIELDS: Record<'blog' | 'events' | 'series' | 'workshops' | 'pages', Described> = {
  blog: {
    title: 'Blogbeitrag (blog)',
    fields: {
      title: `Titel, höchstens ${TITLE_MAX.blog} Zeichen. Pflicht.`,
      subtitle: 'Untertitel, ein kurzer Satz. Steht im Karussell und unter dem Titel.',
      excerpt: 'Anrisstext, ein bis zwei Sätze. Steht in der Blogliste und im Karussell.',
      cover: `Titelbild. ${IMAGE}`,
      body: `Inhalt des Beitrags. ${RICH_TEXT}`,
      author:
        'Autor:in. Leer lassen: es gilt der Name des Kontos. Nur bei Gastbeiträgen einen anderen Namen eintragen.',
      readingTime: 'Lesezeit, z. B. „6 MIN“.',
      badge: 'Aufkleber am Bild im Karussell. Vorgabe „NEU IM BLOG“, normalerweise so lassen.',
      workshops: WORKSHOPS,
      hideFromHero: '`true`: nicht auf der Startseite zeigen, weder im Karussell noch an der Fotoleine.',
      publishedAt: PUBLISHED_AT,
      slug: SLUG,
    },
  },
  events: {
    title: 'Event (events)',
    intro: 'Jeder Termin ist ein eigenes Event, auch wenn er zu einer Reihe gehört.',
    fields: {
      title: `Titel, höchstens ${TITLE_MAX.events} Zeichen, ohne Datum. Pflicht.`,
      subtitle: 'Untertitel, ein kurzer Satz. Steht unter dem Titel, im Karussell und in den Listen.',
      date: 'Tag des Events, mittags in UTC: `2027-03-14T12:00:00.000Z`. Die Uhrzeit steht nur in `timeLabel`. Pflicht.',
      endDate: 'Letzter Tag, nur bei mehrtägigen Events. Gleiches Format wie `date`.',
      timeLabel:
        'Uhrzeit als Text: „18–21“, „19:30–21:30“ oder „ab 10“. Die ersten beiden Zahlen gelten im Kalender als Beginn und Ende, also keine anderen Zahlen davor. Leer heißt „ganztägig“: Ist die Uhrzeit unbekannt, frag.',
      location: 'Ort. Vorgabe „Kennedyallee 18“; bei Terminen woanders immer eintragen.',
      category: 'Etikett in Großbuchstaben, z. B. „WORKSHOP“ oder „FÜR ALLE · KOSTENLOS“.',
      tagColor: `Farbe des Etiketts: ${TAG_COLORS}.`,
      cancelled:
        '`true`: der Termin fällt aus. Die Website zeigt überall „Abgesagt“ und bietet keine Anmeldung mehr an. Lass Titel und Texte dabei unverändert; `false` macht die Absage rückgängig.',
      cancelReason: 'Grund der Absage, ein kurzer Satz, höchstens 140 Zeichen. Nur mit `cancelled`; nie raten.',
      replacement:
        'ID des Events, das stattdessen stattfindet. Nur mit `cancelled`. Die Website verlinkt es, sobald es online ist.',
      membersOnly:
        '`true`: nur für Mitglieder. Die Website zeigt das Zeichen selbst und lädt zur Mitgliedschaft statt zur Teilnahme ein.',
      free: 'Vorgabe `true`: die Website wirbt mit „kostenlos“. Auf `false` setzen, wenn es etwas kostet oder jeder selbst einen Beitrag wählt.',
      signupUrl:
        'Adresse der Anmeldung oder des Ticketverkaufs, mit `https://`. Eine Veranstaltung aus unserem Ticketshop zeigt ihr Formular direkt auf der Seite, andere Adressen bekommen einen Knopf. Leer, wenn keine Anmeldung nötig ist.',
      image: `Bild. ${IMAGE}`,
      description: 'Kurzbeschreibung, ein bis zwei Sätze. Steht in Listen, Kacheln und im Karussell.',
      body: `Ausführlicher Text. ${RICH_TEXT} Bei einem Termin einer Reihe leer lassen, wenn der Text der Reihe reicht.`,
      hideFromHero: '`true` bei wiederkehrenden Terminen: nicht im Karussell der Startseite zeigen.',
      series: 'ID der Reihe aus `findSeries`, nur bei wiederkehrenden Terminen.',
      seriesNote: 'Was an diesem einen Termin der Reihe besonders ist. Steht als Kasten über dem Text.',
      workshops: WORKSHOPS,
      publishedAt: PUBLISHED_AT,
      slug: SLUG,
    },
  },
  series: {
    title: 'Reihe (series)',
    intro:
      'Eine Reihe beschreibt wiederkehrende Termine und hat eine eigene Seite. Nicht jedes Konto darf Reihen anlegen; lehnt das CMS ab, sag das der Person.',
    fields: {
      title: `Titel, höchstens ${TITLE_MAX.events} Zeichen. Neue Termine übernehmen ihn. Pflicht.`,
      timeLabel: 'Uhrzeit wie beim Event, z. B. „18–21“. Neue Termine übernehmen sie.',
      rhythm:
        'Rhythmus als Text. Leer lassen, wenn es eine Regel gibt. Nur ausfüllen, wenn es anders klingen soll, z. B. „meist am 1. Sonntag im Monat“.',
      schedule:
        'Regel, nach der die Reihe ihre Termine für 3 Monate selbst anlegt, sobald sie veröffentlicht ist. `kind`: `none` (von Hand), `weekly`, `everyNWeeks`, `nthWeekday` oder `dayOfMonth`. Dazu je nach Regel `weekday` (`"1"` = Montag bis `"7"` = Sonntag), `nth` (`"1"` bis `"4"`, `"-1"` = letzter), `interval` (alle 2 bis 8 Wochen), `dayOfMonth` (1 bis 31) und `startDate` (erster Termin, Pflicht bei `everyNWeeks`). `extraDates`: zusätzliche Termine, je ein `date`. `pauses`: Zeiträume ohne Termine, je `from` und `to`. Feiertage überspringt die Regel nicht: Frag, ob eine Pause nötig ist.',
      location: 'Ort. Vorgabe „Kennedyallee 18“.',
      membersOnly: '`true`: nur für Mitglieder.',
      category: 'Etikett in Großbuchstaben, z. B. „FÜR ALLE · KOSTENLOS“.',
      tagColor: `Farbe des Etiketts: ${TAG_COLORS}.`,
      image: `Bild. ${IMAGE}`,
      description: 'Ein bis zwei Sätze: was die Reihe ist und für wen.',
      body: `Was einen erwartet, was man mitbringt, wie man dazukommt. ${RICH_TEXT}`,
      workshops: `${WORKSHOPS} Neue Termine übernehmen sie.`,
      slug: SLUG,
    },
  },
  workshops: {
    title: 'Werkstatt (workshops)',
    intro: `Damit Suchende die Seite finden, braucht sie zusammen mindestens ${MIN_PAGE_WORDS} Wörter in Einleitung, Tätigkeiten, Maschinen, Sicherheit, Material und den übrigen Texten. Fehlt dafür Wissen, frag; füll nie mit Erfundenem auf.`,
    fields: {
      title: 'Name der Werkstatt, höchstens 40 Zeichen. Pflicht.',
      verbs: 'Was man hier tut, mit Verben, höchstens 60 Zeichen: „Löten, messen, reparieren“.',
      summary: 'Zwei, drei Maschinen für die Karte: „Lötstationen · Oszilloskope · Reflowofen“.',
      promise: `Einleitung oben auf der Seite, ein bis zwei Sätze: was du hier machen kannst. Mindestens ${MIN_INTRO_CHARS} Zeichen, denn Suchmaschinen zeigen sie unter dem Link. „in Bonn“ ergänzt die Website dort selbst.`,
      cover: `Foto im Kopf der Seite. ${IMAGE}`,
      coverCaption: 'Bildunterschrift, ein paar Wörter, z. B. „Spielzeug-Reparatur · 2021“.',
      facts: 'Kurzinfos: `where` (Raum, Etage), `hours` (wann offen), `cost` (Kosten). Unbekanntes leer lassen.',
      makes:
        'Was man hier machen kann, 3 bis 6 Einträge: `title` mit Verb („Schaltungen löten“), `text` mit einem Satz.',
      machines:
        'Maschinen: `name`, `access` und `note` (Hinweis, z. B. „max. 3 mm Stahl“). `access` ist `free` (frei nutzbar), `briefing` (nach Einweisung), `training` (nach Ausbildung) oder `supervised` (nur mit Werkstattpat:in). Nie raten: Ist der Zugang unklar, frag; bis zur Antwort gilt `briefing`.',
      safety: 'Sicherheitsregeln aus der Werkstatt, je ein `text`.',
      materials: 'Material und Kosten, einfacher Text.',
      contact:
        'Ansprechperson: `name`, `role` (z. B. „Werkstattpat:in“), `photo` (Medien-ID, nur mit Einwilligung), `linkLabel` und `linkUrl` (Knopf zu Formular oder Chat), `note` (Zusatz).',
      cta: 'Band am Ende der Seite: `heading` und `text`. Leer lassen: die Website schreibt „Lust auf …?“.',
      icon: 'Werkzeug-Zeichnung: `loetkolben`, `schluessel`, `saege`, `schere`, `spule`, `geodreieck` oder `laser`.',
      order: 'Reihenfolge auf der Werkstatt-Wand, kleine Zahl zuerst. Nur auf Wunsch ändern.',
      slug: SLUG,
    },
  },
  pages: {
    title: 'Seite (pages)',
    intro:
      'Seiten wie Verein oder Mitmachen bestehen aus Bausteinen. Ändere nur, worum du gebeten wurdest, und lass alle anderen Bausteine unverändert.',
    fields: {
      title: 'Titel der Seite. Pflicht.',
      publishedAt: PUBLISHED_AT,
      slug: SLUG,
      layout:
        'Liste der Bausteine in der Reihenfolge der Seite. Jeder hat einen `blockType` (siehe „Bausteine“). Schick immer die ganze Liste, sonst fehlt der Rest.',
    },
  },
}

const TAG = 'Etikett über der Überschrift, kurz und in Großbuchstaben.'
const HEADING = 'Überschrift.'
const INTRO = 'Einleitung, ein bis zwei Sätze.'
const LINK = 'Knopf mit `label` (Text) und `url` (`/verein` oder ganze Adresse).'

/** The building blocks of pages (`layout`) and those inside formatted text, by blockType. */
export const BLOCK_FIELDS: Record<string, Described> = {
  pageIntro: {
    title: 'Seitenkopf',
    intro: 'Steht am Anfang fast jeder Seite.',
    fields: {
      headline: 'Große Überschrift. Pflicht.',
      lede: 'Kursiver Satz darunter; dient auch als Beschreibung in Suchmaschinen (höchstens 160 Zeichen).',
      tag: TAG,
      tagColor: '`green` oder `orange`.',
      meta: 'Kleine Zeile neben dem Etikett.',
    },
  },
  jumpBar: {
    title: 'Sprungleiste',
    intro:
      'Zeigt für jeden Abschnitt der Seite einen Link dorthin, höchstens einmal je Seite und am besten direkt unter dem Seitenkopf. Sie hat keine Felder: Die Namen sind die Überschriften der anderen Bausteine und im Text die der Ebene `h2`.',
    fields: {},
  },
  sectionHeading: {
    title: 'Abschnitt-Überschrift',
    fields: { heading: `${HEADING} Pflicht.`, tag: TAG, tagColor: '`green` oder `orange`.' },
  },
  prose: { title: 'Text', fields: { body: `Der Text. Pflicht. ${RICH_TEXT}` } },
  columns: {
    title: 'Zwei Spalten',
    intro: 'Am Handy untereinander, links zuerst. Darin gehen nur `prose`, `quote`, `timeline` und `people`.',
    fields: {
      split: 'Aufteilung: `1-1`, `3-2`, `2-1`, `1-2` oder `2-3`.',
      left: 'Bausteine der linken Spalte.',
      right: 'Bausteine der rechten Spalte.',
    },
  },
  quote: { title: 'Zitat', fields: { text: 'Das Zitat ohne Anführungszeichen, die setzt die Website. Pflicht.' } },
  timeline: {
    title: 'Zeitleiste',
    fields: {
      title: 'Titel, normal geschrieben; die Website zeigt ihn in Großbuchstaben.',
      items: 'Einträge mit `year` (auch „Heute“) und `text`.',
    },
  },
  values: { title: 'Werte', fields: { items: 'Bis zu 6 Karten mit `title` und `text`.' } },
  people: {
    title: 'Menschen & Ansprechpartner',
    fields: {
      tag: TAG,
      heading: HEADING,
      intro: INTRO,
      people: 'Personen mit `name` (voller Name), `role` und `email`. Nur mit ihrer Zustimmung.',
    },
  },
  press: {
    title: 'Wir in den Medien',
    fields: {
      tag: TAG,
      heading: HEADING,
      intro: INTRO,
      items:
        'Berichte mit `outlet` (Medium), `date`, `title` und entweder `url` oder `document` (Medien-ID eines PDFs). Die Website sortiert nach Datum.',
      contactEmail: 'E-Mail-Adresse für Presseanfragen.',
    },
  },
  documents: {
    title: 'Dokumente',
    fields: {
      tag: TAG,
      heading: HEADING,
      intro: INTRO,
      items: 'Dokumente mit `title`, `version` (Stand, z. B. „beschlossen am 17.06.2023“) und `document` (Medien-ID).',
    },
  },
  donate: {
    title: 'Spenden',
    intro: 'Kontodaten nur ändern, wenn die Person sie dir ausdrücklich nennt. Danach muss jemand den QR-Code testen.',
    fields: {
      tag: TAG,
      heading: HEADING,
      intro: INTRO,
      bank: 'Überweisung: `holder` (Kontoinhaber), `bankName`, `iban`, `bic`, `reference` (Verwendungszweck), `notice` (Hinweis im gelben Kasten).',
      paypalUrl: 'PayPal-Link mit `https://`.',
      betterplaceUrl: 'betterplace-Link mit `https://`.',
      receipt: 'Text zur Spendenquittung. Rechtlich wichtig: nur nach Vorgabe ändern.',
    },
  },
  supporters: {
    title: 'Förderer',
    fields: {
      tag: TAG,
      heading: HEADING,
      intro: INTRO,
      formerHeading: 'Überschrift für frühere Förderer.',
      supporters:
        'Förderer mit `name`, `url`, `description`, `logo` und `logoDark` (Medien-IDs, das zweite für den dunklen Modus) und `current` (`true` = fördert uns aktuell).',
    },
  },
  joinOptions: {
    title: 'Mitmachen',
    fields: {
      options:
        'Bis zu 3 Karten mit `number` („01“), `eyebrow` („AKTIV“), `tint` (`green` hebt hervor, sonst `light`), `title`, `text` und `link` (`label`, `url`).',
      location:
        'Anfahrt: `eyebrow`, `title`, `line` (Adresse), `transit` (Bus und Bahn), `map` (Medien-ID, leer = eigene Karte), `mapPlaceholder`.',
    },
  },
  workshops: {
    title: 'Werkstatt-Wand',
    intro: 'Die Karten kommen von selbst aus den Werkstätten.',
    fields: {
      variant: '`preview` (kompakt) oder `detailed` (mit mehr Text).',
      tagLabel: TAG,
      tagColor: '`green` oder `orange`.',
      heading: HEADING,
      allLink: LINK,
      note: 'Handschriftliche Notiz.',
      hint: 'Hinweis unter den Karten.',
      hintCta: LINK,
      footnote: 'Fußnote, nur bei `detailed`.',
    },
  },
  ctaBand: {
    title: 'Grünes Band',
    intro: 'Lädt am Ende einer Seite zum Mitmachen ein.',
    fields: { heading: `${HEADING} Pflicht.`, text: 'Ein bis zwei Sätze.', primary: LINK, secondary: LINK },
  },
  hero: {
    title: 'Karussell',
    intro: 'Die Startseite füllt ihr Karussell selbst. Diesen Baustein nur auf ausdrücklichen Wunsch verwenden.',
    fields: {
      faces:
        'Bis zu 3 Seiten mit `headline` (Pflicht), `eyebrow`, `lede`, `description`, `image`, `imagePlaceholder`, `caption`, `badge`, `note`, `pillLabel`, `cornerLabel`, `accent` (`green`, `orange`), `variant` (`standard`, `event`), bei Events `eventDay`, `eventMonth`, `eventWeekday`, dazu `meta` (Liste mit `value`), `primaryStyle` (`white`, `orange`) sowie `primary` und `secondary` (Knöpfe mit `label` und `url`).',
    },
  },
  eventFeed: {
    title: 'Termine mit Seitenleiste',
    intro:
      'Von Hand gefüllt und deshalb schnell veraltet. Leg Termine als Events an; diesen Baustein nur auf ausdrücklichen Wunsch verwenden.',
    fields: {
      tagLabel: TAG,
      heading: HEADING,
      allLink: LINK,
      events: 'Zeilen mit `day`, `sub`, `tag`, `tagColor`, `title`, `text` und `link` (`label`, `url`).',
      sidebar:
        '`hoursTitle`, `hoursBadge`, `hours` (Zeilen mit `day`, `note`, `time`, `highlight`), `hoursFootnote`, `infoEyebrow`, `infoText`, `infoLink` (`label`, `url`).',
    },
  },
  eventsList: {
    title: 'Terminliste',
    intro:
      'Von Hand gefüllt und deshalb schnell veraltet. Leg Termine als Events an; diesen Baustein nur auf ausdrücklichen Wunsch verwenden.',
    fields: {
      events: 'Zeilen mit `day`, `sub`, `tag`, `tagColor`, `time`, `title`, `text` und `link` (`label`, `url`).',
      sidebar:
        '`bigTitle`, `bigEvents` (Zeilen mit `title`, `meta`), `infoTitle`, `infoText`, `infoLink` (`label`, `url`).',
    },
  },
  polaroidCard: {
    title: 'Polaroid (nur im formatierten Text)',
    fields: {
      image: `Foto, Pflicht. ${IMAGE}`,
      caption: 'Kurze Bildunterschrift.',
      rotate: 'Neigung in Grad, z. B. -3 oder 2.',
    },
  },
  anchor: {
    title: 'Sprungmarke (nur im Baustein Text)',
    fields: {
      anchor:
        'Name, z. B. „tickets“ für den Link `/seite#tickets`. Veröffentlichte Namen nie ändern, andere verlinken darauf.',
    },
  },
}

/**
 * Fields an AI leaves alone, each with the reason. `*` stands for every
 * collection; `block:` marks a building block.
 */
export const NOT_FOR_AI: Record<string, string> = {
  '*._status': 'Die KI schreibt immer Entwürfe.',
  '*.reviewStatus': 'Den Stand der Prüfung setzen Menschen im CMS.',
  '*.reviewNote': 'Gehört zur Prüfung.',
  '*.submittedAt': 'Gehört zur Prüfung.',
  '*.reviewedBy': 'Gehört zur Prüfung.',
  '*.createdBy': 'Setzt das CMS selbst.',
  '*.lastEditedBy': 'Setzt das CMS selbst.',
  '*.lastEditedViaClaude': 'Setzt das CMS selbst.',
  '*.folder': 'Das CMS sortiert Beiträge und Events selbst ein; Ordner sieht man nur im CMS.',
  'blog.legacyId': 'Leitet Adressen der alten Website um.',
  'events.legacyId': 'Leitet Adressen der alten Website um.',
  'events.seriesSlot': 'Setzt die Reihe selbst.',
  'events.seriesOverrides': 'Hält das CMS selbst fest.',
  'series.skipped': 'Entsteht, wenn jemand einen Termin löscht.',
  'block:workshops.items': 'Alte Karten, die niemand mehr sieht.',
}

/** The smallest formatted text the CMS accepts: a paragraph with a link, a heading, a list. */
export const RICH_TEXT_EXAMPLE = {
  root: {
    type: 'root',
    version: 1,
    direction: 'ltr',
    format: '',
    indent: 0,
    children: [
      {
        type: 'paragraph',
        version: 1,
        children: [
          { type: 'text', version: 1, text: 'Komm zur ' },
          {
            type: 'link',
            version: 3,
            fields: { linkType: 'custom', url: '/events', newTab: false },
            children: [{ type: 'text', version: 1, text: 'Offenen Tür' }],
          },
          { type: 'text', version: 1, text: '.', format: 0 },
        ],
      },
      { type: 'heading', version: 1, tag: 'h2', children: [{ type: 'text', version: 1, text: 'Mitbringen' }] },
      {
        type: 'list',
        version: 1,
        listType: 'bullet',
        tag: 'ul',
        start: 1,
        children: [
          { type: 'listitem', version: 1, value: 1, children: [{ type: 'text', version: 1, text: 'Neugier' }] },
        ],
      },
    ],
  },
}

const fieldList = (fields: FieldTexts) => ({
  list: Object.entries(fields).map(([name, text]) => `\`${name}\`: ${text}`),
})
const described = ({ title, intro, fields }: Described): GuideSection => ({
  title,
  parts: [...(intro ? [intro] : []), ...(Object.keys(fields).length ? [fieldList(fields)] : [])],
})

/** For the AI above all: which field is for what, and how values have to look. */
export const fieldReference: GuideChapter = {
  title: 'Felder im CMS',
  sections: [
    {
      title: 'Beim Ändern beachten',
      parts: [
        {
          list: [
            'Lies vorher die neueste Fassung: `find…` mit `id` und `draft: true`. Sonst siehst du nur, was online ist, und übergehst einen offenen Entwurf.',
            'Schick nur die Felder, die sich ändern.',
            'Einen Entwurf speichert das CMS auch unvollständig. Zu lange Titel und fehlende Pflichtfelder meldet es erst beim Einreichen: Achte selbst darauf.',
            'Listen und formatierte Texte werden als Ganzes ersetzt. Schick immer alle Einträge mit, auch die unveränderten samt `id`.',
            'Ändere immer einen Eintrag über seine `id`, nie viele auf einmal über `where`.',
          ],
        },
      ],
    },
    ...Object.values(COLLECTION_FIELDS).map(described),
    ...Object.entries(BLOCK_FIELDS).map(([slug, block]) =>
      described({ ...block, title: `Baustein ${block.title} (${slug})` }),
    ),
    {
      title: 'Formatierter Text',
      parts: [
        'Die Felder `body` erwarten JSON (Lexical). Dieses Beispiel zeigt Absatz, Link, Zwischenüberschrift (`h2`, darunter `h3`) und Liste. Fett ist `format: 1` am Textstück, kursiv `format: 2`.',
        { code: JSON.stringify(RICH_TEXT_EXAMPLE) },
        'Ein Foto im Text ist ein eigener Eintrag in `children`; `12` steht für die Medien-ID:',
        {
          code: JSON.stringify({
            type: 'block',
            version: 2,
            format: '',
            fields: { blockType: 'polaroidCard', image: 12, caption: 'Erster Versuch' },
          }),
        },
      ],
    },
    {
      title: 'Diese Felder füllst du nie aus',
      parts: [
        {
          list: Object.entries(NOT_FOR_AI).map(
            ([path, reason]) => `\`${path.replace(/^\*\./, '').replace(/^block:/, 'Baustein ')}\`: ${reason}`,
          ),
        },
      ],
    },
  ],
}
