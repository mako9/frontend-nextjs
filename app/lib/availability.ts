import { ItemTimeInterval } from '../models/item'

/**
 * The rules for a set of weekly lending windows, and the only place the web app reads or writes their
 * `HH:mm` times.
 *
 * They mirror `TimeIntervalModel` in the backend (`TimeIntervalModel.kt`) rather than inventing anything:
 * `contains` there compares day-of-week and time-of-day only, inclusive at both ends, with no wrap-around
 * across the week (:82-93), and a *set* is valid only when no other window contains one window's start or
 * end (:55-69) - which is why two windows that merely touch are as invalid as two that overlap.
 *
 * The client enforces these because the server does not. A set the server dislikes is answered with HTTP
 * 200 and then reads back as `availability: []` - `parseJsonString` catches its own validation failure and
 * returns `emptyList` (:43-53) - and an empty list means *bookable on any date* (`ItemService.kt:485`). An
 * owner who composes one of those sets on the phone or here has just restricted their item into being
 * bookable at any time, with nothing in the response to say so. Rejecting the set on write is the
 * backend's job and is plan 2b's; refusing to send it is ours, and is the only thing that works today.
 *
 * Times always go out as `HH:mmZ`, the form measured to be accepted, and come in as the local part of
 * whatever `HH:mm` arrives with the offset discarded, which is what the server does too
 * (`TimeIntervalModel.kt:38`). Every stored value it answers is UTC, so no non-`Z` value can be read here
 * except one a person typed at the API.
 *
 * The same rules exist in Flutter (`frontend_flutter/lib/model/availability_rules.dart`), and the 21-row
 * table in `availability.test.ts` is the same table there. One owner, two clients, one item: a set refused
 * by one and accepted by the other means the owner's restriction silently disappears when they switch
 * devices. Change one, change the other in the same commit.
 */

/**
 * A window as the editor holds it, before it is a request body. Every field is nullable because `null` is
 * the one honest value for "this arrived from the API in a shape we could not read" - a row of that kind is
 * reported by `validateWindows` rather than silently turned into midnight. Nothing in the UI can produce a
 * null: every control offers whole days and whole times.
 */
export type DraftWindow = {
    startDayOfWeek: number | null
    endDayOfWeek: number | null
    startMinutes: number | null
    endMinutes: number | null
}

/**
 * The first thing wrong with a set, naming the window - and for an overlap, both of them, because "these
 * two touch" is not actionable advice about one of them.
 */
export type AvailabilityRejection =
    | { code: 'timeInvalid'; index: number }
    | { code: 'dayInvalid'; index: number }
    | { code: 'invertedWeek'; index: number }
    | { code: 'emptyWindow'; index: number }
    | { code: 'endsBeforeStart'; index: number }
    | { code: 'overlaps'; index: number; other: number }

const WIRE_TIME = /^(\d{2}):(\d{2})(?::\d{2})?(?:Z|[+-]\d{2}:\d{2})?$/

export function parseWireTime(text: string): number | null {
    const parts = WIRE_TIME.exec(text)
    if (!parts) return null
    const hours = Number(parts[1])
    const minutes = Number(parts[2])
    if (hours > 23 || minutes > 59) return null
    return hours * 60 + minutes
}

export function toWireTime(minutes: number): string {
    const hours = Math.floor(minutes / 60)
    const rest = minutes % 60
    return `${String(hours).padStart(2, '0')}:${String(rest).padStart(2, '0')}Z`
}

export function windowsToDraft(windows: ItemTimeInterval[]): DraftWindow[] {
    return windows.map((window) => ({
        startDayOfWeek: window.startDayOfWeek,
        endDayOfWeek: window.endDayOfWeek,
        startMinutes: parseWireTime(window.startTimeAt),
        endMinutes: parseWireTime(window.endTimeAt),
    }))
}

/**
 * Only ever call this for a set `validateWindows` accepted. The casts below are honest for such a set and a
 * lie for any other, which is why there is no null check here to hide behind: an unvalidated set must be
 * refused by the caller, not serialised with invented values.
 */
export function draftToWindows(drafts: DraftWindow[]): ItemTimeInterval[] {
    return drafts.map((draft) => ({
        startDayOfWeek: draft.startDayOfWeek as number,
        endDayOfWeek: draft.endDayOfWeek as number,
        startTimeAt: toWireTime(draft.startMinutes as number),
        endTimeAt: toWireTime(draft.endMinutes as number),
    }))
}

/** A new row is complete and valid (Mon 09:00-17:00), so "Add window" can never block its own save button. */
export function emptyDraft(): DraftWindow {
    return { startDayOfWeek: 1, endDayOfWeek: 1, startMinutes: 540, endMinutes: 1020 }
}

/** `TimeIntervalModel.contains` (:82-93): day and time-of-day only, inclusive, no wrap-around. */
export function containsMinute(row: DraftWindow, dayOfWeek: number, minuteOfDay: number): boolean {
    const startDay = row.startDayOfWeek
    const endDay = row.endDayOfWeek
    const start = row.startMinutes
    const end = row.endMinutes
    if (startDay === null || endDay === null || start === null || end === null) return false
    if (startDay === endDay) {
        return dayOfWeek === startDay && minuteOfDay >= start && minuteOfDay <= end
    }
    if (dayOfWeek === startDay && minuteOfDay < start) return false
    if (dayOfWeek === endDay && minuteOfDay > end) return false
    return dayOfWeek >= startDay && dayOfWeek <= endDay
}

/**
 * The first rejection, or null. The order matters as much as the rules: both clients check in this order so
 * the same bad set produces the same first message whichever device it was composed on.
 */
export function validateWindows(drafts: DraftWindow[]): AvailabilityRejection | null {
    for (let index = 0; index < drafts.length; index++) {
        const row = drafts[index]
        if (row.startMinutes === null || row.endMinutes === null) {
            return { code: 'timeInvalid', index }
        }
        if (
            row.startDayOfWeek === null ||
            row.endDayOfWeek === null ||
            row.startDayOfWeek < 1 ||
            row.startDayOfWeek > 7 ||
            row.endDayOfWeek < 1 ||
            row.endDayOfWeek > 7
        ) {
            return { code: 'dayInvalid', index }
        }
        if (row.startDayOfWeek > row.endDayOfWeek) return { code: 'invertedWeek', index }
        if (row.startDayOfWeek === row.endDayOfWeek) {
            if (row.startMinutes === row.endMinutes) return { code: 'emptyWindow', index }
            if (row.endMinutes < row.startMinutes) return { code: 'endsBeforeStart', index }
        }
    }
    for (let index = 0; index < drafts.length; index++) {
        for (let other = 0; other < drafts.length; other++) {
            if (index === other) continue
            const candidate = drafts[index]
            if (
                containsMinute(
                    drafts[other],
                    candidate.startDayOfWeek as number,
                    candidate.startMinutes as number
                ) ||
                containsMinute(
                    drafts[other],
                    candidate.endDayOfWeek as number,
                    candidate.endMinutes as number
                )
            ) {
                return { code: 'overlaps', index, other }
            }
        }
    }
    return null
}

/**
 * The value for an `<input type="date">`: the owner's own calendar day, built from the local getters.
 * `toISOString().slice(0, 10)` would be the UTC day, which is the day before for every owner west of
 * Greenwich - and an owner who picks a Friday and sees a Thursday appear has lost a day of lending.
 */
export function dayInputValue(iso: string | null): string {
    if (!iso) return ''
    const date = new Date(iso)
    if (Number.isNaN(date.getTime())) return ''
    const month = String(date.getMonth() + 1).padStart(2, '0')
    const day = String(date.getDate()).padStart(2, '0')
    return `${date.getFullYear()}-${month}-${day}`
}

/**
 * The instant an owner means by "available until <that day>": local midnight at the start of the day they
 * picked. `new Date('YYYY-MM-DDT00:00:00')` with no suffix is parsed as local time, and `toISOString()`
 * writes the UTC form the backend parses as an `OffsetDateTime`.
 *
 * The Flutter app sends the same instant for the same picked day (`JsonUtil.parseDateTime` answers
 * `2026-12-31T00:00:00+01:00`), which is the whole reason the convention is this one: two clients that mean
 * different things by a day for the same field is a bug an owner cannot see.
 */
export function dayInputToInstant(value: string): string {
    return new Date(`${value}T00:00:00`).toISOString()
}
