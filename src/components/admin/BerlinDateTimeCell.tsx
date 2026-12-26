import type { DefaultServerCellComponentProps } from 'payload'
import { berlinTime } from '@/lib/eventTime'

/** A date and time in a list, in German time instead of the browser's. */
export function BerlinDateTimeCell({ cellData }: DefaultServerCellComponentProps) {
  return typeof cellData === 'string' && cellData ? <span>{berlinTime(cellData)}</span> : null
}
