// The 23 rows below are the contract the lending-window editor enforces. Fourteen of them were sent to the
// packaged artifact on 2026-11-25 and read back - see backend-quarkus/docs/runbook.md,
// "2026-11-25, plan 2d pre-flight", cited below as RB 1..14 in that table's own order. Three rows are
// labelled derived: they follow from the measured ones and were not themselves sent. Four are client-side
// guards for shapes the server was never probed with, and two more pin the order of the checks rather than a
// verdict. The Flutter rule set
// (frontend_flutter/lib/model/availability_rules.dart) and its test carry the same table on purpose;
// if you change one, change the other in the same commit.
import {
    containsMinute,
    dayInputToInstant,
    dayInputValue,
    draftToWindows,
    emptyDraft,
    parseWireTime,
    toWireTime,
    validateWindows,
    windowsToDraft,
    AvailabilityRejection,
    DraftWindow,
} from './availability'
import { ItemTimeInterval } from '../models/item'

const row = (
    sd: number | null,
    ed: number | null,
    st: string | null,
    et: string | null
): DraftWindow => ({
    startDayOfWeek: sd,
    endDayOfWeek: ed,
    startMinutes: st === null ? null : parseWireTime(st),
    endMinutes: et === null ? null : parseWireTime(et),
})

type TableRow = {
    label: string
    drafts: DraftWindow[]
    verdict: AvailabilityRejection | null
    source: string
}

const table: TableRow[] = [
    {
        label: 'Mon-Wed 09:00-17:00',
        drafts: [row(1, 3, '09:00Z', '17:00Z')],
        verdict: null,
        source: 'measured RB 1',
    },
    {
        label: 'Tue 10:00-12:00',
        drafts: [row(2, 2, '10:00Z', '12:00Z')],
        verdict: null,
        source: 'measured RB 2',
    },
    {
        label: 'Tue 10:00-10:00 (zero length)',
        drafts: [row(2, 2, '10:00Z', '10:00Z')],
        verdict: { code: 'emptyWindow', index: 0 },
        source: 'measured RB 6 (200, reads back [])',
    },
    {
        label: 'Fri->Mon 09:00-17:00 (inverted week)',
        drafts: [row(5, 1, '09:00Z', '17:00Z')],
        verdict: { code: 'invertedWeek', index: 0 },
        source: 'measured RB 13 (kept, matches nothing)',
    },
    {
        label: 'Mon-Wed 09-17 + Tue-Thu 08-12',
        drafts: [row(1, 3, '09:00Z', '17:00Z'), row(2, 4, '08:00Z', '12:00Z')],
        verdict: { code: 'overlaps', index: 0, other: 1 },
        source: 'derived from RB 9 and RB 12; this pair was not sent',
    },
    {
        label: 'Mon 09-12 + Thu 14-18',
        drafts: [row(1, 1, '09:00Z', '12:00Z'), row(4, 4, '14:00Z', '18:00Z')],
        verdict: null,
        source: 'measured RB 3',
    },
    {
        label: 'Mon-Sun 00:00-23:59 (whole week)',
        drafts: [row(1, 7, '00:00Z', '23:59Z')],
        verdict: null,
        source: 'measured RB 4',
    },
    {
        label: 'Mon 23:59 -> Tue 00:01',
        drafts: [row(1, 2, '23:59Z', '00:01Z')],
        verdict: null,
        source: 'measured RB 5',
    },
    {
        label: 'Mon 09-12 + Mon 12-17 (touching)',
        drafts: [row(1, 1, '09:00Z', '12:00Z'), row(1, 1, '12:00Z', '17:00Z')],
        verdict: { code: 'overlaps', index: 0, other: 1 },
        source: 'measured RB 7 (200, reads back [])',
    },
    {
        label: 'Mon 09-12 + Mon 12:01-17 (one-minute gap)',
        drafts: [row(1, 1, '09:00Z', '12:00Z'), row(1, 1, '12:01Z', '17:00Z')],
        verdict: null,
        source: 'measured RB 11',
    },
    {
        label: 'the same window twice',
        drafts: [row(1, 3, '09:00Z', '17:00Z'), row(1, 3, '09:00Z', '17:00Z')],
        verdict: { code: 'overlaps', index: 0, other: 1 },
        source: 'measured RB 8 (200, reads back [])',
    },
    {
        label: 'Mon-Wed 09-17 nested in Mon-Thu 08-18',
        drafts: [row(1, 3, '09:00Z', '17:00Z'), row(1, 4, '08:00Z', '18:00Z')],
        verdict: { code: 'overlaps', index: 0, other: 1 },
        source: 'measured RB 9 (200, reads back [])',
    },
    {
        label: 'Mon-Wed 09-12 + Wed 13-17 (days touch, times apart)',
        drafts: [row(1, 3, '09:00Z', '12:00Z'), row(3, 3, '13:00Z', '17:00Z')],
        verdict: null,
        source: 'measured RB 12',
    },
    {
        label: 'whole week + Tue 10-11',
        drafts: [row(1, 7, '00:00Z', '23:59Z'), row(2, 2, '10:00Z', '11:00Z')],
        // The pairwise scan meets the containment when it looks at window 2, so window 2 is the one named.
        // The pair is symmetric - the copy names both numbers either way.
        verdict: { code: 'overlaps', index: 1, other: 0 },
        source: 'measured RB 10 (200, reads back [])',
    },
    {
        label: 'Tue 12:00-10:00 (same day, backwards clock)',
        drafts: [row(2, 2, '12:00Z', '10:00Z')],
        verdict: { code: 'endsBeforeStart', index: 0 },
        source: 'measured RB 14 (kept, matches nothing)',
    },
    {
        label: 'Mon 09-12 + Wed 09-12 + Fri 09-12',
        drafts: [
            row(1, 1, '09:00Z', '12:00Z'),
            row(3, 3, '09:00Z', '12:00Z'),
            row(5, 5, '09:00Z', '12:00Z'),
        ],
        verdict: null,
        source: 'derived from RB 3 and RB 12; not sent',
    },
    {
        label: 'Tue 08-09 + Tue 13-14 (second pair, same day)',
        drafts: [row(2, 2, '08:00Z', '09:00Z'), row(2, 2, '13:00Z', '14:00Z')],
        verdict: null,
        source: 'derived from RB 3 and RB 11; not sent',
    },
    {
        label: 'wire startTimeAt "9:00Z" (no leading zero)',
        drafts: [row(1, 2, '9:00Z', '17:00Z')],
        verdict: { code: 'timeInvalid', index: 0 },
        source: 'guard: the server was never probed with it',
    },
    {
        label: 'wire endTimeAt ""',
        drafts: [row(1, 2, '09:00Z', '')],
        verdict: { code: 'timeInvalid', index: 0 },
        source: 'guard: the server was never probed with it',
    },
    {
        label: 'startDayOfWeek 0',
        drafts: [row(0, 3, '09:00Z', '17:00Z')],
        verdict: { code: 'dayInvalid', index: 0 },
        source: 'guard: outside java.time.DayOfWeek',
    },
    {
        label: 'endDayOfWeek 8',
        drafts: [row(1, 8, '09:00Z', '17:00Z')],
        verdict: { code: 'dayInvalid', index: 0 },
        source: 'guard: outside java.time.DayOfWeek',
    },
    // Everything above pins *verdicts*. The two rows here pin the *order* of the checks instead, because both
    // rule files call that order load-bearing and nothing else in the table can see it: swapping the time and
    // day checks, or running the same-day checks before the inverted-week one, leaves every existing verdict
    // untouched in both clients. A one-sided reorder in a rule set that lives in two repositories is exactly
    // the drift the shared table exists to catch, so the order gets rows of its own.
    {
        label: 'no time and day 0 (time checked before day)',
        drafts: [row(0, 3, null, '17:00Z')],
        verdict: { code: 'timeInvalid', index: 0 },
        source: 'guard: pins the check order, not a measured shape',
    },
    {
        label: 'Fri->Mon 09-09 (inverted week before empty window)',
        drafts: [row(5, 1, '09:00Z', '09:00Z')],
        verdict: { code: 'invertedWeek', index: 0 },
        source: 'guard: pins the check order, not a measured shape',
    },
]

it.each(table)('$label ($source)', ({ drafts, verdict }) => {
    expect(validateWindows(drafts)).toEqual(verdict)
})

it('discards the offset the way the server does', () => {
    expect(parseWireTime('08:30+01:00')).toBe(510)
    expect(parseWireTime('08:30Z')).toBe(510)
})

it('writes the one time form measured to be accepted', () => {
    expect(toWireTime(540)).toBe('09:00Z')
    expect(toWireTime(0)).toBe('00:00Z')
    expect(parseWireTime(toWireTime(1439))).toBe(1439)
})

it('round-trips the artifact answer unchanged', () => {
    const wire: ItemTimeInterval[] = [
        { startDayOfWeek: 1, endDayOfWeek: 3, startTimeAt: '09:00Z', endTimeAt: '17:00Z' },
        { startDayOfWeek: 5, endDayOfWeek: 5, startTimeAt: '23:59Z', endTimeAt: '23:59Z' },
    ]
    expect(draftToWindows(windowsToDraft(wire))).toEqual(wire)
})

it('an unreadable wire time becomes a null field, not a zero', () => {
    const [draft] = windowsToDraft([
        { startDayOfWeek: 1, endDayOfWeek: 2, startTimeAt: '9:00Z', endTimeAt: '17:00Z' },
    ])
    expect(draft.startMinutes).toBeNull()
    expect(validateWindows([draft])).toEqual({ code: 'timeInvalid', index: 0 })
})

it('shows a stored instant as the local day, and sends back the start of that day', () => {
    expect(dayInputValue(null)).toBe('')
    // Built as local midnight so the expectation holds in UTC (where CI runs) and in CET (where the author
    // does): the whole point of the helper is that the day the owner sees is their own, not UTC's.
    expect(dayInputValue(new Date(2026, 11, 31).toISOString())).toBe('2026-12-31')
    expect(dayInputToInstant('2026-12-31')).toBe(new Date('2026-12-31T00:00:00').toISOString())
    expect(dayInputToInstant(dayInputValue(new Date(2026, 11, 31).toISOString()))).toBe(
        new Date(2026, 11, 31).toISOString()
    )
})

it('a new row is a complete, valid window', () => {
    expect(emptyDraft()).toEqual({
        startDayOfWeek: 1,
        endDayOfWeek: 1,
        startMinutes: 540,
        endMinutes: 1020,
    })
    expect(validateWindows([emptyDraft()])).toBeNull()
})

// The three branches of TimeIntervalModel.contains, one assertion each. Row 8 of the table above is the
// case that catches a naive "end must be later than start" shortcut: Mon 23:59 -> Tue 00:01 is legal.
it('mirrors contains(): same-day windows are inclusive at both ends', () => {
    const tuesday = row(2, 2, '10:00Z', '12:00Z')
    expect(containsMinute(tuesday, 2, 600)).toBe(true)
    expect(containsMinute(tuesday, 2, 720)).toBe(true)
    expect(containsMinute(tuesday, 2, 599)).toBe(false)
    expect(containsMinute(tuesday, 3, 660)).toBe(false)
})

it('mirrors contains(): a span compares only the endpoints of its own days', () => {
    const span = row(1, 3, '09:00Z', '17:00Z')
    expect(containsMinute(span, 1, 539)).toBe(false)
    expect(containsMinute(span, 1, 540)).toBe(true)
    expect(containsMinute(span, 2, 0)).toBe(true)
    expect(containsMinute(span, 3, 1020)).toBe(true)
    expect(containsMinute(span, 3, 1021)).toBe(false)
})

it('mirrors contains(): there is no wrap-around across the week', () => {
    const overnight = row(1, 2, '23:59Z', '00:01Z')
    expect(containsMinute(overnight, 1, 1439)).toBe(true)
    expect(containsMinute(overnight, 2, 1)).toBe(true)
    expect(containsMinute(overnight, 2, 2)).toBe(false)
    expect(containsMinute(overnight, 3, 0)).toBe(false)
    const backwards = row(5, 1, '09:00Z', '17:00Z')
    expect(containsMinute(backwards, 6, 600)).toBe(false)
})

it('an unreadable row contains nothing', () => {
    expect(containsMinute(row(null, 3, '09:00Z', '17:00Z'), 2, 600)).toBe(false)
    expect(containsMinute(row(1, 3, null, '17:00Z'), 2, 600)).toBe(false)
})
