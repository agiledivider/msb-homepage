/** Base URL used by live preview (iframe origin check + absolute links). */
export const serverURL = process.env.NEXT_PUBLIC_SERVER_URL || 'http://localhost:3000'

/**
 * Build the URL for both the admin "Preview" button (draft preview) and the
 * live-preview iframe. It points at the /next/preview route, which enables
 * Next.js Draft Mode (auth-checked) and redirects to `path`.
 */
export const generatePreviewPath = ({ path }: { path: string }) => {
  const params = new URLSearchParams({ path })
  return `/next/preview?${params.toString()}`
}

/**
 * Inline <head> script in draft mode: marks a page that is shown inside the CMS
 * (live preview). The draft-mode cookie can't tell: it stays in the browser, so
 * after one preview an editor's normal visits are in draft mode, too.
 */
export const FRAMED_SCRIPT = `if(window.self!==window.top)document.documentElement.dataset.framed=''`
