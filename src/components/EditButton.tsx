import { faPen } from '@fortawesome/free-solid-svg-icons'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { type EditTarget, editHref } from '@/lib/editHref'
import { BTN_SECONDARY } from './ui'

/** Below the header (z-20), whose menu and search have to open over the button. */
const PLACE = 'fixed right-4 bottom-[calc(1rem+env(safe-area-inset-bottom))] z-10 md:right-6'
/** On phones a round button with only the pencil. */
const SHAPE =
  'inline-flex size-12 items-center justify-center gap-2 rounded-full text-[15px] font-bold shadow-[0_6px_18px_-6px_rgba(0,0,0,.5)] md:h-11 md:w-auto md:px-5'
/** Not on paper, and not in the CMS preview, where the form is already open next to it (FRAMED_SCRIPT). */
const HIDDEN = 'print:hidden in-data-framed:hidden'
/** Room below the last links of the page, so that the button covers none of them. */
const FOOTER_ROOM = 'not-print:[:root:not([data-framed])_&~footer]:pb-[calc(5rem+env(safe-area-inset-bottom))]'

/**
 * "Bearbeiten" for whoever may edit what this page shows (S5.8). A server
 * component without client code, and it brings its own styles for the footer:
 * a visitor's page holds no trace of it. Put it last in the page.
 */
export async function EditButton({ target }: { target: EditTarget }) {
  const href = await editHref(target)
  if (!href) return null
  return (
    <a href={href} className={`${PLACE} ${SHAPE} ${BTN_SECONDARY} ${HIDDEN} ${FOOTER_ROOM}`}>
      <FontAwesomeIcon icon={faPen} className="size-4" aria-hidden="true" />
      <span className="max-md:sr-only">Bearbeiten</span>
    </a>
  )
}
