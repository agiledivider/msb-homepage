'use client'

import { DatePicker, FieldDescription, FieldError, FieldLabel, useField } from '@payloadcms/ui'
import type { DateFieldClientProps } from 'payload'
import { fromPickerDate, toPickerDate } from '@/lib/eventTime'

/**
 * Payload's date and time field, but always in German time. Its own `timezone`
 * option would store a zone with every entry and show a zone picker.
 */
export function BerlinDateTimeField({ field, path: pathFromProps, readOnly }: DateFieldClientProps) {
  const { path, value, setValue, showError, disabled } = useField<string | null>({
    potentiallyStalePath: pathFromProps,
  })
  return (
    <div className={`field-type date-time-field${showError ? ' date-time-field--has-error' : ''}`}>
      <FieldLabel label={field.label} path={path} required={field.required} />
      <div className="field-type__wrap" id={`field-${path}`}>
        <FieldError path={path} showError={showError} />
        <DatePicker
          displayFormat="dd.MM.yyyy, HH:mm"
          onChange={(picked) => setValue(picked ? fromPickerDate(picked) : null)}
          pickerAppearance="dayAndTime"
          readOnly={readOnly || disabled}
          timeFormat="HH:mm"
          timeIntervals={15}
          value={value ? toPickerDate(value) : undefined}
        />
      </div>
      <FieldDescription description={field.admin?.description} path={path} />
    </div>
  )
}
