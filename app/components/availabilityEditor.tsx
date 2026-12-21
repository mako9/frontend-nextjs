import React from 'react'
import Button from './button'
import inputStyles from '../styles/input.module.css'
import { weekDays } from '../models/item'
import { AvailabilityRejection, DraftWindow, emptyDraft } from '../lib/availability'

/**
 * The owner's weekly lending windows, as a list of editable rows.
 *
 * Deliberately built from native `select` and `input[type=time]` rather than the shared `Dropdown`: that
 * component keeps `initialOption` in its own `useState` and never re-syncs it (dropdown.tsx:37-38) and
 * registers a window listener with no dependency array, so N of them inside a list that changes on every
 * keystroke is exactly the case it gets wrong. All the state lives in the parent instead, which makes the
 * row list a pure function of `drafts`.
 *
 * Two things are on purpose. A new row starts complete and valid (Mon 09:00-17:00), so pressing "Add
 * window" can never leave the owner holding a set that blocks their own save button. And a time field that
 * has been cleared is stored as "no time" (null) rather than silently reverted to what was there before:
 * the rules then say which window is broken and the parent disables Save, which is a conversation, whereas
 * a field that puts back a value the owner just deleted is a gaslight.
 *
 * This component owns the message map for the six rejection codes - both clients do, in their own editor -
 * so a page that shows this must not translate the codes a second time. The rules themselves are in
 * app/lib/availability.ts, because the Flutter app has to enforce the identical set.
 */
export default function AvailabilityEditor({
    drafts,
    onChange,
    rejection,
    t,
}: {
    drafts: DraftWindow[]
    onChange: (drafts: DraftWindow[]) => void
    rejection: AvailabilityRejection | null
    t: (key: string, options?: Record<string, unknown>) => string
}) {
    const days = weekDays(t)
    const label = (key: string, index: number) => `${t(`item.availability.${key}`)} ${index + 1}`

    const patch = (index: number, changes: Partial<DraftWindow>) => {
        onChange(drafts.map((draft, i) => (i === index ? { ...draft, ...changes } : draft)))
    }

    const setMinutes = (index: number, field: 'startMinutes' | 'endMinutes', text: string) => {
        // '' is what a browser reports when the owner deletes the text; anything else has to be a whole
        // time, and a browser's own half-typed value ("07:") is ignored rather than stored as a wrong one.
        if (text === '') {
            patch(index, { [field]: null } as Partial<DraftWindow>)
            return
        }
        const parsed = parseTimeInput(text)
        if (parsed !== null) patch(index, { [field]: parsed } as Partial<DraftWindow>)
    }

    const invalidOn = (index: number) =>
        rejection !== null &&
        (rejection.index === index || ('other' in rejection && rejection.other === index))

    return (
        <div>
            <p>{t('item.availability.hint')}</p>
            {drafts.map((draft, index) => (
                <div
                    className="horizontal_container"
                    key={index}
                    style={invalidOn(index) ? { borderBottom: '2px solid orange' } : undefined}
                >
                    <select
                        aria-label={label('fromDay', index)}
                        className={inputStyles.input}
                        value={draft.startDayOfWeek ?? ''}
                        onChange={(event) =>
                            patch(index, { startDayOfWeek: Number(event.target.value) })
                        }
                    >
                        {days.map((day) => (
                            <option key={day.id} value={day.id}>
                                {day.label}
                            </option>
                        ))}
                    </select>
                    <select
                        aria-label={label('toDay', index)}
                        className={inputStyles.input}
                        value={draft.endDayOfWeek ?? ''}
                        onChange={(event) =>
                            patch(index, { endDayOfWeek: Number(event.target.value) })
                        }
                    >
                        {days.map((day) => (
                            <option key={day.id} value={day.id}>
                                {day.label}
                            </option>
                        ))}
                    </select>
                    <input
                        type="time"
                        aria-label={label('fromTime', index)}
                        className={inputStyles.input}
                        value={minutesToInput(draft.startMinutes)}
                        onChange={(event) =>
                            setMinutes(index, 'startMinutes', event.target.value)
                        }
                    />
                    <input
                        type="time"
                        aria-label={label('toTime', index)}
                        className={inputStyles.input}
                        value={minutesToInput(draft.endMinutes)}
                        onChange={(event) => setMinutes(index, 'endMinutes', event.target.value)}
                    />
                    <Button
                        title={t('item.availability.removeWindow')}
                        onClick={() => onChange(drafts.filter((_, i) => i !== index))}
                    />
                </div>
            ))}
            <div style={{ display: 'flex' }}>
                <Button
                    title={t('item.availability.addWindow')}
                    onClick={() => onChange(drafts.concat([emptyDraft()]))}
                />
            </div>
            {rejection ? (
                <p style={{ color: 'orange' }}>
                    {rejection.code === 'overlaps'
                        ? t('item.availability.overlaps', {
                              a: rejection.index + 1,
                              b: rejection.other + 1,
                          })
                        : t(`item.availability.${rejection.code}`, { row: rejection.index + 1 })}
                </p>
            ) : null}
        </div>
    )
}

/** The `input[type=time]` form: `HH:mm`, and empty for "no time". Never `HH:mmZ` - that renders blank. */
function minutesToInput(minutes: number | null): string {
    if (minutes === null) return ''
    const hours = Math.floor(minutes / 60)
    const rest = minutes % 60
    return `${String(hours).padStart(2, '0')}:${String(rest).padStart(2, '0')}`
}

function parseTimeInput(text: string): number | null {
    const parts = /^(\d{1,2}):(\d{2})$/.exec(text)
    if (!parts) return null
    const hours = Number(parts[1])
    const minutes = Number(parts[2])
    if (hours > 23 || minutes > 59) return null
    return hours * 60 + minutes
}
