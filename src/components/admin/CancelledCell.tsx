import type { DefaultServerCellComponentProps } from 'payload'
import { CANCELLED_LABEL } from '@/lib/cancellation'

/** The "Abgesagt" column of the event list: only cancelled events say something. */
export function CancelledCell({ cellData }: DefaultServerCellComponentProps) {
  return cellData === true ? <strong>{CANCELLED_LABEL}</strong> : null
}
