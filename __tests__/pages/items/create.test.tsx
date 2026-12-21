import React from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import createItemPage, { getServerSideProps } from '../../../pages/items/create'
import { StateProvider } from '../../../app/components/context'

jest.mock('app/lib/communities', () => ({
    getMyCommunities: jest.fn(),
}))
jest.mock('app/lib/items', () => ({
    createItem: jest.fn().mockResolvedValue({ uuid: 'new-item' }),
    uploadItemImage: jest.fn().mockResolvedValue(undefined),
}))
jest.mock('app/utils/session', () => ({
    getServerSideSession: jest.fn().mockResolvedValue({ accessToken: 'token' }),
}))

const { getMyCommunities } = require('app/lib/communities')

const mockCommunitiesPage = {
    content: [{ uuid: 'com-1', name: 'Test Community' }],
    isFirstPage: true, isLastPage: true, pageNumber: 0, pageSize: 10, totalElements: 1, totalPages: 1,
}

const Page = createItemPage as React.ComponentType<any>

describe('Create Item page — getServerSideProps', () => {
    test('fetches communities and returns as props', async () => {
        getMyCommunities.mockResolvedValue(mockCommunitiesPage)
        const context = { req: {}, res: {}, locale: 'en' }
        const result = await getServerSideProps(context as any)
        if ('props' in result) {
            expect(result.props.myCommunities).toEqual(mockCommunitiesPage)
        }
    })
})

describe('Create Item page — component', () => {
    test('renders name input field', () => {
        render(
            <StateProvider>
                <Page myCommunities={mockCommunitiesPage} />
            </StateProvider>
        )
        expect(screen.getByPlaceholderText('name')).toBeInTheDocument()
    })

    test('renders save button', () => {
        render(
            <StateProvider>
                <Page myCommunities={mockCommunitiesPage} />
            </StateProvider>
        )
        expect(screen.getByRole('button', { name: 'save' })).toBeInTheDocument()
    })

    // a neighbour who has never heard of ComShare should not have to discover the approval switch to
    // find out that lending here is a yes/no decision the owner makes
    test('a new item asks for approval by default', () => {
        render(
            <StateProvider>
                <Page myCommunities={mockCommunitiesPage} />
            </StateProvider>
        )
        expect(
            screen.getByRole('checkbox', { name: 'item.requiresApproval' })
        ).toBeChecked()
    })

    test('a new item is listed as active, and that is a separate decision from approval', () => {
        render(
            <StateProvider>
                <Page myCommunities={mockCommunitiesPage} />
            </StateProvider>
        )
        expect(screen.getByRole('checkbox', { name: 'item.isActive' })).toBeChecked()
    })

    test('has auth marker', () => {
        expect((createItemPage as any).auth).toBe(true)
    })
})

// An owner who takes the time to say "weekdays 9 to 5" must not have that thrown away by the form. Before
// this existed the create body hard-coded availability: [] (create.tsx:107), so a web-created item was
// bookable on any day, and runbook.md's window table had to be measured by PUTting JSON at the API.
describe('Create Item page — the lending window it sends', () => {
    const renderPage = () =>
        render(
            <StateProvider>
                <Page myCommunities={mockCommunitiesPage} />
            </StateProvider>
        )

    beforeEach(() => {
        const { createItem } = require('app/lib/items')
        createItem.mockReset()
        createItem.mockResolvedValue({ uuid: 'new-item' })
    })

    test('adds a lending window to the created item', async () => {
        const { createItem } = require('app/lib/items')
        renderPage()
        fireEvent.click(screen.getByRole('button', { name: 'item.availability.addWindow' }))
        fireEvent.click(screen.getByRole('button', { name: 'save' }))
        await waitFor(() => expect(createItem).toHaveBeenCalled())
        expect(createItem.mock.calls[0][0].availability).toEqual([
            { startDayOfWeek: 1, endDayOfWeek: 1, startTimeAt: '09:00Z', endTimeAt: '17:00Z' },
        ])
    })

    // The field says "available until", and the phone already sends the start of the day it picked. The web
    // must mean the same instant, or the same two taps mean different things by a day depending on the device.
    test('sends the start of the picked day as the end date', async () => {
        const { createItem } = require('app/lib/items')
        renderPage()
        fireEvent.change(screen.getByLabelText('item.availability.availableUntil'), {
            target: { value: '2027-03-05' },
        })
        fireEvent.click(screen.getByRole('button', { name: 'save' }))
        await waitFor(() => expect(createItem).toHaveBeenCalled())
        expect(createItem.mock.calls[0][0].availableUntil).toBe(
            new Date('2027-03-05T00:00:00').toISOString()
        )
    })

    test('no end date is sent as null, and the clear button gets back to it', async () => {
        const { createItem } = require('app/lib/items')
        renderPage()
        fireEvent.change(screen.getByLabelText('item.availability.availableUntil'), {
            target: { value: '2027-03-05' },
        })
        fireEvent.click(screen.getByRole('button', { name: 'item.availability.noUntil' }))
        fireEvent.click(screen.getByRole('button', { name: 'save' }))
        await waitFor(() => expect(createItem).toHaveBeenCalled())
        expect(createItem.mock.calls[0][0].availableUntil).toBeNull()
    })

    // create.tsx:115 dereferences createdItem.uuid, so a save that must not happen must not reach the call.
    test('the save button refuses to send a set the rules reject', async () => {
        const { createItem } = require('app/lib/items')
        renderPage()
        fireEvent.click(screen.getByRole('button', { name: 'item.availability.addWindow' }))
        fireEvent.click(screen.getByRole('button', { name: 'item.availability.addWindow' }))
        // two identical rows: the second touches the first, which reads back as "no restriction" server-side
        expect(screen.getByRole('button', { name: 'save' })).toBeDisabled()
        expect(screen.getByText('item.availability.overlaps')).toBeInTheDocument()
        fireEvent.click(screen.getByRole('button', { name: 'save' }))
        expect(createItem).not.toHaveBeenCalled()
    })
})
