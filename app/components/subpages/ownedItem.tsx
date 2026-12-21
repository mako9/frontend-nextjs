import Head from 'next/head'
import utilStyles from '../../styles/utils.module.css'
import inputStyles from '../../styles/input.module.css'
import keyStyles from '../../styles/keyValue.module.css'
import Input from '../input'
import { useEffect, useState } from 'react'
import Button from '../button'
import {
    getItemImage,
    deleteItem,
    editItem,
    uploadItemImage,
    deleteItemImage,
} from '../../lib/items'
import Dropdown, { DropdownOption } from '../dropdown'
import { clientSideRequest } from '../../utils/request'
import { useStateValue } from '../../components/context'
import { useRouter } from 'next/router'
import ImageGallery from '../imageGallery'
import FileUpload from '../FileUpload'
import { Item, itemCategories } from '../../models/item'
import AvailabilityEditor from '../availabilityEditor'
import {
    dayInputToInstant,
    dayInputValue,
    draftToWindows,
    validateWindows,
    windowsToDraft,
} from '../../lib/availability'
import type { DraftWindow } from '../../lib/availability'

export default function ownedItem(
    session,
    itemData: Item,
    itemImageData,
    myCommunities,
    t
) {
    const { state, setState } = useStateValue()
    const router = useRouter()

    const [name, setName] = useState(itemData.name)
    const [street, setStreet] = useState(itemData.street)
    const [houseNumber, setHouseNumber] = useState(itemData.houseNumber)
    const [postalCode, setPostalCode] = useState(itemData.postalCode)
    const [city, setCity] = useState(itemData.city)
    const [isActive, setIsActive] = useState(itemData.isActive)
    const [requiresApproval, setRequiresApproval] = useState(itemData.requiresApproval ?? false)
    const initialCommunity = myCommunities.find(
        (e) => e.uuid === itemData.communityUuid
    )
    const [community, setCommunity] = useState<DropdownOption | null>(
        initialCommunity
            ? { id: initialCommunity.uuid, label: initialCommunity.name }
            : null
    )
    const initialCategories = itemData.categories
        .map((category) => itemCategories(t).find((e) => e.id === category))
        .filter((c): c is { id: string; label: string } => c !== undefined)
    const [categories, setCategories] = useState(initialCategories)
    const [images, setImages] = useState<String[]>([])
    const [currentImageIndex, setCurrentImageIndex] = useState(0)

    // Seeded from the item, then owned by this form: PATCH replaces the column, so the windows are only safe
    // while they live in something the owner can see and change. These two `useState` calls are unconditional
    // and above the `useEffect` below on purpose — `ownedItem` is *called* by pages/items/[id].tsx, so they
    // join that page's hook list, and this repo has no react-hooks lint to catch getting the order wrong.
    const [availability, setAvailability] = useState<DraftWindow[]>(() =>
        windowsToDraft(itemData.availability ?? [])
    )
    const [availableUntilDay, setAvailableUntilDay] = useState(
        dayInputValue(itemData.availableUntil)
    )
    const windowRejection = validateWindows(availability)

    useEffect(() => {
        const createdUrls: string[] = []
        async function loadImages() {
            let itemImages: String[] = []
            for (const itemImageUuid of itemImageData) {
                const itemImageBlob: Blob | null = await getItemImage(
                    itemImageUuid,
                    session
                )
                if (itemImageBlob) {
                    const url = URL.createObjectURL(itemImageBlob)
                    createdUrls.push(url)
                    itemImages.push(url)
                }
            }
            setImages(itemImages)
        }
        loadImages()
        return () => {
            createdUrls.forEach((url) => URL.revokeObjectURL(url))
        }
    }, [])

    const editItemWithLoading = clientSideRequest(editItem, state, setState)
    const deleteItemWithLoading = clientSideRequest(deleteItem, state, setState)
    const deleteItemImageWithLoading = clientSideRequest(
        deleteItemImage,
        state,
        setState
    )
    const uploadImageWithLoading = clientSideRequest(
        uploadItemImage,
        state,
        setState
    )
    const onHandleImageUpload = async (uploadImage: File) => {
        await uploadImageWithLoading(itemData.uuid, uploadImage, session)
        const newImages = images.concat([URL.createObjectURL(uploadImage)])
        setImages(newImages)
        const newIndex = newImages.length - 1
        setCurrentImageIndex(newIndex)
    }
    const onHandleItemDelete = async () => {
        await deleteItemWithLoading(itemData.uuid, session)
        router.back()
    }
    const onHandleItemImageDelete = async () => {
        await deleteItemImageWithLoading(
            itemImageData[currentImageIndex],
            session
        )
        const urlToRevoke = images[currentImageIndex] as string
        setImages(images.filter((_, i) => i !== currentImageIndex))
        setCurrentImageIndex(Math.max(0, currentImageIndex - 1))
        URL.revokeObjectURL(urlToRevoke)
    }

    return (
        <div>
            <Head>
                <title>{itemData.name}</title>
            </Head>
            <article>
                <h1 className={utilStyles.headingXl}>{itemData.name}</h1>
            </article>
            <h3>{t('item.images')}</h3>
            <div>
                {images.length > 0 ? (
                    <div className="horizontal_container">
                        <ImageGallery
                            images={images}
                            currentImageIndex={currentImageIndex}
                            setCurrentImageIndex={setCurrentImageIndex}
                            t={t}
                        />
                        <div>
                            <Button
                                title={t('item.deleteImage')}
                                onClick={onHandleItemImageDelete}
                            />
                        </div>
                    </div>
                ) : null}
                {images.length > 0 ? <br /> : null}
                <FileUpload
                    title={t('item.uploadImage')}
                    handleUploadedFile={onHandleImageUpload}
                    t={t}
                />
            </div>
            <br />
            <h3>{t('name')}</h3>
            <Input
                input={name}
                setInput={setName}
                placeholder={t('name')}
                className={'input_left'}
            />
            <br />
            <br />
            <h3>{t('address')}</h3>
            <div className="horizontal_container">
                <Input
                    input={street}
                    setInput={setStreet}
                    placeholder={t('street')}
                    className={'input_left'}
                />
                <Input
                    input={houseNumber}
                    setInput={setHouseNumber}
                    placeholder={t('houseNumber')}
                    className={'input_right'}
                />
            </div>
            <div className="vertical_spacer" />
            <div className="horizontal_container">
                <Input
                    input={postalCode}
                    setInput={setPostalCode}
                    placeholder={t('postalCode')}
                    className={'input_left'}
                />
                <Input
                    input={city}
                    setInput={setCity}
                    placeholder={t('city')}
                    className={'input_right'}
                />
            </div>
            <br />
            <div className="horizontal_container">
                <text className={keyStyles.key}>{t('item.isActive')}</text>
                <input
                    className={inputStyles.input_right}
                    type="checkbox"
                    onChange={(e) => setIsActive(!isActive)}
                    checked={isActive}
                />
            </div>
            <br />
            <div className="horizontal_container">
                <text className={keyStyles.key}>{t('item.requiresApproval')}</text>
                <input
                    className={inputStyles.input_right}
                    type="checkbox"
                    onChange={() => setRequiresApproval(!requiresApproval)}
                    checked={requiresApproval}
                />
            </div>
            <br />
            <h3>{t('item.relatedCommunity')}</h3>
            <Dropdown
                options={myCommunities.map((e) => ({
                    id: e.uuid,
                    label: e.name,
                }))}
                placeHolder={t('pleaseSelect')}
                isMulti={false}
                isSearchable={true}
                onChange={(value) => setCommunity(value)}
                initialOption={community ? [community] : []}
            />
            <br />
            <h3>{t('item.category.category')}</h3>
            <Dropdown
                options={itemCategories(t)}
                placeHolder={t('pleaseSelect')}
                isMulti={true}
                isSearchable={true}
                onChange={(values) => setCategories(values)}
                initialOption={categories}
            />
            <br />
            <h3>{t('item.availability.title')}</h3>
            <AvailabilityEditor
                drafts={availability}
                onChange={setAvailability}
                rejection={windowRejection}
                t={t}
            />
            <br />
            <h3>{t('item.availability.availableUntil')}</h3>
            <input
                aria-label={t('item.availability.availableUntil')}
                className={inputStyles.input_left}
                type="date"
                value={availableUntilDay}
                onChange={(event) => setAvailableUntilDay(event.target.value)}
            />
            {availableUntilDay !== '' ? (
                <Button
                    title={t('item.availability.noUntil')}
                    onClick={() => setAvailableUntilDay('')}
                />
            ) : null}
            <br />
            <br />
            <div style={{ display: 'flex' }}>
                <Button
                    title={t('save')}
                    isDisabled={windowRejection !== null}
                    onClick={() => {
                        // The disabled button is what the owner sees; this is what makes the rule hold anyway.
                        if (windowRejection) return
                        editItemWithLoading(
                            {
                                street,
                                houseNumber,
                                postalCode,
                                city,
                                uuid: itemData.uuid,
                                name: name,
                                isActive: isActive,
                                requiresApproval,
                                categories: categories.map(
                                    (category) => category.id
                                ),
                                communityUuid: community ? community.id : null,
                                userUuid: itemData.userUuid,
                                availability: draftToWindows(availability),
                                availableUntil:
                                    availableUntilDay === ''
                                        ? null
                                        : dayInputToInstant(availableUntilDay),
                                description: itemData.description,
                                communityName: '',
                            },
                            session
                        )
                    }}
                />
                <Button title={t('delete')} onClick={onHandleItemDelete} />
            </div>
        </div>
    )
}
