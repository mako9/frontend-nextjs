import React from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { StateProvider } from '../context'
import ownedItem from './ownedItem'

jest.mock('../../lib/items', () => ({
    getItemImage: jest.fn().mockResolvedValue(new Blob(['img'])),
    editItem: jest.fn().mockResolvedValue({}),
    deleteItem: jest.fn().mockResolvedValue(undefined),
    uploadItemImage: jest.fn().mockResolvedValue(undefined),
    deleteItemImage: jest.fn().mockResolvedValue(undefined),
}))

jest.mock('react-table', () => ({
    useTable: ({ columns, data }: { columns: any[]; data: any[] }) => ({
        getTableProps: () => ({}),
        getTableBodyProps: () => ({}),
        headerGroups: [],
        rows: [],
        prepareRow: jest.fn(),
    }),
}))

const t = (key: string) => key
const mockSession = { accessToken: 'token' }
const windows = [
    { startDayOfWeek: 1, endDayOfWeek: 3, startTimeAt: '09:00Z', endTimeAt: '17:00Z' },
]
// Local midnight, on purpose. A hard-coded UTC instant would be a different *day* under CI's UTC than under
// the author's CET, and "which day did the owner pick?" is exactly what this field is.
const availableUntil = new Date(2026, 11, 31).toISOString()
const mockItemData = {
    uuid: 'item-1',
    name: 'Power Drill',
    categories: ['TOOL'],
    street: 'Main St',
    houseNumber: '1',
    postalCode: '12345',
    city: 'Munich',
    communityUuid: 'com-1',
    userUuid: 'user-1',
    isActive: true,
    availability: windows,
    availableUntil: availableUntil,
    description: 'A powerful drill',
    requiresApproval: true,
    communityName: 'Test Community',
    firstImageUuid: null,
}
const mockMyCommunities = [
    { uuid: 'com-1', name: 'Test Community' },
]

// `any` on purpose, and it is worth saying why rather than leaving it to look like carelessness: `Item` declares
// every field except requiresApproval as required, which is its own inaccuracy about what the API actually
// answers (several of them are nullable server-side and one is often absent). A test whose whole job is to hand
// the component an incomplete payload cannot be written inside that type without a cast that lies in the other
// direction. The default stays the full, real fixture; only the deliberately-short ones are loose.
const Wrapper = ({item = mockItemData}: {item?: any}) =>
    ownedItem(mockSession, item, [], mockMyCommunities, t)

describe('ownedItem', () => {
    test('renders item name', () => {
        render(
            <StateProvider>
                <Wrapper />
            </StateProvider>
        )
        expect(screen.getAllByText('Power Drill').length).toBeGreaterThan(0)
    })

    test('renders save and delete buttons', () => {
        render(
            <StateProvider>
                <Wrapper />
            </StateProvider>
        )
        expect(screen.getByRole('button', { name: 'save' })).toBeInTheDocument()
        expect(screen.getByRole('button', { name: 'delete' })).toBeInTheDocument()
    })

    test('renders name and address input fields', () => {
        render(
            <StateProvider>
                <Wrapper />
            </StateProvider>
        )
        expect(screen.getByDisplayValue('Power Drill')).toBeInTheDocument()
        expect(screen.getByDisplayValue('Munich')).toBeInTheDocument()
    })

    test('shows both switches as the item has them', () => {
        render(
            <StateProvider>
                <Wrapper />
            </StateProvider>
        )
        // The component renders two checkboxes: isActive then requiresApproval. The fixture says both are on,
        // and the point of the assertion is that they *follow the fixture* - the first version of this test
        // handed the fixture no requiresApproval at all and expected unchecked, which proved nothing about the
        // item and quietly defended a default that contradicts the server.
        const checkboxes = screen.getAllByRole('checkbox')
        expect(checkboxes.length).toBeGreaterThanOrEqual(2)
        expect(checkboxes[0]).toBeChecked()
        expect(checkboxes[1]).toBeChecked()
    })

    test('an item that does not answer requiresApproval is shown asking for approval', () => {
        // The field is optional in the web type, so a payload without it has to land on the server's own
        // default rather than the opposite one: approval is the product's baseline, and an untouched save
        // here would otherwise switch an owner's bookings to auto-confirmed without them asking.
        // Written out rather than spread off the fixture: the point of this payload is what is *not* in it,
        // and an explicit short object says that better than a destructure of a name that starts with an
        // underscore to dodge an unused-variable warning.
        const withoutFlag = {
            uuid: 'item-1',
            name: 'Power Drill',
            categories: ['TOOL'],
            communityUuid: 'com-1',
            isActive: true,
            availability: windows,
        }
        render(
            <StateProvider>
                <Wrapper item={withoutFlag}/>
            </StateProvider>
        )
        expect(screen.getAllByRole('checkbox')[1]).toBeChecked()
    })

    // PATCH replaces the availability column from the body, so what the edit form sends is what the item now
    // is. Before this the form echoed itemData back (ownedItem.tsx:249), which round-tripped a value it never
    // showed the owner and made the windows uneditable rather than lost.
    describe('the lending windows it saves', () => {
        const { editItem } = require('../../lib/items')

        beforeEach(() => {
            editItem.mockReset()
            editItem.mockResolvedValue({})
        })

        const renderSubpage = () =>
            render(
                <StateProvider>
                    <Wrapper />
                </StateProvider>
            )

        test('an untouched save keeps the item windows and end date', async () => {
            renderSubpage()
            fireEvent.click(screen.getByRole('button', { name: 'save' }))
            await waitFor(() => expect(editItem).toHaveBeenCalled())
            const body = editItem.mock.calls[0][0]
            expect(body.availability).toEqual(windows)
            expect(body.availableUntil).toBe(availableUntil)
        })

        test('a window added here reaches the saved item', async () => {
            renderSubpage()
            fireEvent.click(screen.getByRole('button', { name: 'item.availability.addWindow' }))
            // The new row is Mon 09:00-17:00, which the item's own Mon-Wed window already covers, so move it
            // to Friday first — the same trap a real owner hits, and the reason "Add window" cannot just append.
            fireEvent.change(screen.getByLabelText('item.availability.fromDay 2'), {
                target: { value: '5' },
            })
            fireEvent.change(screen.getByLabelText('item.availability.toDay 2'), {
                target: { value: '5' },
            })
            fireEvent.click(screen.getByRole('button', { name: 'save' }))
            await waitFor(() => expect(editItem).toHaveBeenCalled())
            expect(editItem.mock.calls[0][0].availability).toEqual([
                ...windows,
                { startDayOfWeek: 5, endDayOfWeek: 5, startTimeAt: '09:00Z', endTimeAt: '17:00Z' },
            ])
        })

        test('a set the rules reject is not saved, and says which window is wrong', () => {
            renderSubpage()
            fireEvent.click(screen.getByRole('button', { name: 'item.availability.addWindow' }))
            fireEvent.click(screen.getByRole('button', { name: 'item.availability.addWindow' }))
            expect(screen.getByRole('button', { name: 'save' })).toBeDisabled()
            expect(screen.getByText('item.availability.overlaps')).toBeInTheDocument()
            fireEvent.click(screen.getByRole('button', { name: 'save' }))
            expect(editItem).not.toHaveBeenCalled()
        })
    })
})
