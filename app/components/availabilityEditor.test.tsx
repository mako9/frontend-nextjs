import React, { useState } from 'react'
import { render, screen, fireEvent } from '@testing-library/react'
import AvailabilityEditor from './availabilityEditor'
import { emptyDraft, validateWindows, draftToWindows, DraftWindow } from '../lib/availability'

// The subpage convention (ownedItem.test.tsx:24): `t` arrives as a prop and the test's `t` is the identity
// function, so every accessible name and every rendered message in here is the raw key. That is a feature -
// a test that asserted English would silently stop asserting anything the day the copy changed.
const t = (key: string) => key

const Harness = ({
    initial = [],
    onEmit,
}: {
    initial?: DraftWindow[]
    onEmit: (drafts: DraftWindow[]) => void
}) => {
    const [drafts, setDrafts] = useState<DraftWindow[]>(initial)
    return (
        <AvailabilityEditor
            drafts={drafts}
            rejection={validateWindows(drafts)}
            t={t}
            onChange={(next) => {
                onEmit(next)
                setDrafts(next)
            }}
        />
    )
}

it('says what an empty list means, and offers no rows', () => {
    const emit = jest.fn()
    render(<Harness onEmit={emit} />)
    expect(screen.getByText('item.availability.hint')).toBeInTheDocument()
    expect(screen.queryAllByRole('button', { name: 'item.availability.removeWindow' })).toHaveLength(0)
})

it('adds a complete, valid row that round-trips to one window', () => {
    const emit = jest.fn()
    render(<Harness onEmit={emit} />)
    fireEvent.click(screen.getByRole('button', { name: 'item.availability.addWindow' }))
    expect(emit).toHaveBeenLastCalledWith([emptyDraft()])
    expect(screen.getByLabelText('item.availability.fromDay 1')).toHaveValue('1')
    expect(screen.getByLabelText('item.availability.fromTime 1')).toHaveValue('09:00')
    // "Add window" must not be able to create a state that blocks the owner's own save button.
    expect(validateWindows([emptyDraft()])).toBeNull()
    expect(draftToWindows([emptyDraft()])).toEqual([
        { startDayOfWeek: 1, endDayOfWeek: 1, startTimeAt: '09:00Z', endTimeAt: '17:00Z' },
    ])
})

it('removes the row it is told to remove', () => {
    const emit = jest.fn()
    render(<Harness initial={[emptyDraft(), { ...emptyDraft(), startDayOfWeek: 5 }]} onEmit={emit} />)
    fireEvent.click(screen.getAllByRole('button', { name: 'item.availability.removeWindow' })[0])
    expect(emit).toHaveBeenLastCalledWith([{ ...emptyDraft(), startDayOfWeek: 5 }])
})

it('edits a day and a time in place', () => {
    const emit = jest.fn()
    render(<Harness initial={[emptyDraft()]} onEmit={emit} />)
    fireEvent.change(screen.getByLabelText('item.availability.toDay 1'), { target: { value: '4' } })
    fireEvent.change(screen.getByLabelText('item.availability.fromTime 1'), {
        target: { value: '07:30' },
    })
    expect(emit).toHaveBeenLastCalledWith([
        { startDayOfWeek: 1, endDayOfWeek: 4, startMinutes: 450, endMinutes: 1020 },
    ])
})

// A browser lets a person delete the text in a time field, and the wire type has no way to say "no time".
// The honest answer is to store "no time" (null) and let the rules report it: the owner sees which window is
// broken and Save is disabled, instead of a field that silently keeps a value they just deleted.
it('a cleared time becomes no-time, which the rules report', () => {
    const emit = jest.fn()
    render(<Harness initial={[emptyDraft()]} onEmit={emit} />)
    fireEvent.change(screen.getByLabelText('item.availability.fromTime 1'), { target: { value: '' } })
    expect(emit).toHaveBeenLastCalledWith([
        { ...emptyDraft(), startMinutes: null },
    ])
    expect(screen.getByText('item.availability.timeInvalid')).toBeInTheDocument()
    expect(screen.getByLabelText('item.availability.fromTime 1')).toHaveValue('')
})

it('names both windows when two of them touch', () => {
    const emit = jest.fn()
    render(<Harness initial={[emptyDraft(), emptyDraft()]} onEmit={emit} />)
    expect(screen.getByText('item.availability.overlaps')).toBeInTheDocument()
})
