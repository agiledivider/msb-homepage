import chapters from './chapters.json'

/** A tutorial on /admin/hilfe (S5.44): public/hilfe/<id>.mp4 + .vtt + .jpg (docs/HILFE-VIDEOS.md). */
export type HelpVideo = { id: string; title: string; intro: string; chapters: Chapter[] }
export type Chapter = { title: string; startS: number }

export const HELP_PATH = '/hilfe'
/** The KI-Leitfaden to read (S5.20), linked from the help page. */
export const GUIDE_PATH = `${HELP_PATH}/ki-leitfaden`

export const HELP_VIDEOS: HelpVideo[] = [
  {
    id: 'blogbeitrag',
    title: 'Einen Blogbeitrag anlegen',
    intro: 'Vom leeren Formular bis zum Einreichen: was in jedes Feld gehört und was du leer lassen kannst.',
    chapters: chapters.blogbeitrag,
  },
  {
    id: 'event',
    title: 'Ein Event anlegen',
    intro: 'Termin, Anmeldung, Bild und Texte: was jedes Feld auf der Website bewirkt. Und wie du ein Event absagst.',
    chapters: chapters.event,
  },
  {
    id: 'ki-zugang',
    title: 'Mit deiner KI arbeiten',
    intro: 'Einen KI-Zugang anlegen, Claude verbinden und einen Entwurf schreiben lassen.',
    chapters: chapters['ki-zugang'],
  },
]

/** 75 → "1:15" */
export const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
