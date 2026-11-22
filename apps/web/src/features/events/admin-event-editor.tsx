"use client";

import { ActionButton } from "@/components/action-button";
import Image from "next/image";
import type { ChangeEvent, Dispatch, FormEvent, SetStateAction } from "react";
import { ImagePlus, LoaderCircle, Save } from "lucide-react";
import {
  EVENT_CATEGORY_MAX_LENGTH,
  EVENT_DESCRIPTION_MAX_LENGTH,
  EVENT_TITLE_MAX_LENGTH,
  EVENT_VENUE_MAX_LENGTH,
  SUPPORTED_EVENT_IMAGE_TYPES,
  creatableEventStatuses,
  editableEventStatuses,
  eventStatusLabels,
  isAdminLockedEvent,
  type AdminEventFormState,
  type EventTicketTierName,
} from "@/features/events/admin-event-model";
import { EVENT_CATEGORY_OPTIONS, getEventTicketTypes, hasEventEnded } from "@/features/events/event-display";
import { getCitiesForState, nigeriaStateNames } from "@/lib/nigeria-locations";
import { INDIVIDUAL_TICKET_TIER_NAMES, TABLE_TICKET_TIER_NAMES, isTableTicketTier } from "./ticket-tiers";
import type { EventStatus, EventType, StreetzEvent } from "@/lib/types";

type AdminEventEditorProps = {
  eventForm: AdminEventFormState;
  setEventForm: Dispatch<SetStateAction<AdminEventFormState>>;
  editingEvent: StreetzEvent | null;
  isEditing: boolean;
  isSaving: boolean;
  isUploadingCoverImage: boolean;
  isCancellingEvent: boolean;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onUploadCoverImage: (event: ChangeEvent<HTMLInputElement>) => void;
  onRequestCancellation: () => void;
};

export function AdminEventEditor({
  eventForm,
  setEventForm,
  editingEvent,
  isEditing,
  isSaving,
  isUploadingCoverImage,
  isCancellingEvent,
  onSubmit,
  onUploadCoverImage,
  onRequestCancellation,
}: AdminEventEditorProps) {
  const isEditingLockedEvent = Boolean(editingEvent && isAdminLockedEvent(editingEvent));
  const canCancelEditingEvent = Boolean(
    editingEvent && editingEvent.status === "PUBLISHED" && !hasEventEnded(editingEvent),
  );
  const eventStateOptions =
    eventForm.state && !nigeriaStateNames.includes(eventForm.state)
      ? [...nigeriaStateNames, eventForm.state]
      : nigeriaStateNames;
  const knownEventCityOptions = getCitiesForState(eventForm.state);
  const eventCityOptions =
    eventForm.city && !knownEventCityOptions.includes(eventForm.city)
      ? [...knownEventCityOptions, eventForm.city]
      : knownEventCityOptions;

  return (
    <form
      onSubmit={onSubmit}
      className="mx-auto max-w-2xl rounded-3xl border border-line/5 bg-surface p-4 shadow-[0_2px_4px_rgba(0,0,0,0.03)]"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold">{isEditing ? "Edit event" : "Create event"}</h1>
          <p className="mt-1 text-sm text-ink-600">Publish events and set ticket pricing</p>
        </div>
      </div>

      <div className="mt-4 grid gap-3">
        <input
          className="h-12 rounded-full border border-line/8 px-4 text-sm outline-none focus:border-brand focus:ring-1 focus:ring-brand"
          placeholder="Event title"
          value={eventForm.title}
          onChange={(inputEvent) =>
            setEventForm((current) => ({ ...current, title: inputEvent.target.value }))
          }
          minLength={2}
          maxLength={EVENT_TITLE_MAX_LENGTH}
          required
        />
        <label className="grid gap-1 text-xs font-semibold uppercase tracking-[0.08em] text-ink-400">
          Category
          <select
            className="h-12 rounded-full border border-line/8 px-4 text-sm font-medium normal-case tracking-normal text-ink outline-none focus:border-brand focus:ring-1 focus:ring-brand"
            value={eventForm.category}
            onChange={(inputEvent) =>
              setEventForm((current) => ({
                ...current,
                category: inputEvent.target.value.slice(0, EVENT_CATEGORY_MAX_LENGTH),
              }))
            }
            required
          >
            <option value="" disabled>
              Choose category
            </option>
            {EVENT_CATEGORY_OPTIONS.map((category) => (
              <option key={category} value={category}>
                {category}
              </option>
            ))}
          </select>
        </label>
        <div className="grid gap-2">
          <label className="grid gap-1 text-xs font-semibold uppercase tracking-[0.08em] text-ink-400">
            Event type
            <select
              className="h-12 rounded-full border border-line/8 px-4 text-sm font-medium normal-case tracking-normal text-ink outline-none focus:border-brand focus:ring-1 focus:ring-brand"
              value={eventForm.eventType}
              onChange={(event) => setEventForm((current) => ({ ...current, eventType: event.target.value as EventType }))}
              required
            >
              <option value="PUBLIC">Public</option>
              <option value="PRIVATE">Private</option>
              <option value="EXCLUSIVE">Exclusive</option>
            </select>
          </label>
          <p className="text-xs leading-5 text-ink-600">
            {eventForm.eventType === "PUBLIC" ? "The full venue address is visible to everyone." :
              eventForm.eventType === "PRIVATE" ? "The city and state stay visible. Ticket holders receive the full address on their ticket PDF." :
              "The city and state stay visible. Ticket holders receive the address by email 24 hours before the event; later bookings receive it immediately."}
          </p>
          {eventForm.eventType !== "PUBLIC" ? <p className="text-xs leading-5 text-ink-600">Keep the venue address out of the flyer and description.</p> : null}
        </div>
        <textarea
          className="min-h-28 rounded-[18px] border border-line/8 p-4 text-sm outline-none focus:border-brand focus:ring-1 focus:ring-brand"
          placeholder="Description"
          value={eventForm.description}
          onChange={(inputEvent) =>
            setEventForm((current) => ({ ...current, description: inputEvent.target.value }))
          }
          maxLength={EVENT_DESCRIPTION_MAX_LENGTH}
        />
        <div className="rounded-[20px] border border-line/8 p-3">
          <div className="relative grid aspect-video place-items-center overflow-hidden rounded-2xl bg-surface-muted text-center">
            {eventForm.coverImage ? (
              <Image
                src={eventForm.coverImage}
                alt="Event cover preview"
                fill
                sizes="(max-width: 768px) 100vw, 672px"
                className="object-cover"
              />
            ) : (
              <div className="px-4 text-sm font-medium text-ink-400">
                <ImagePlus className="mx-auto mb-2 size-7 text-brand" aria-hidden="true" />
                Upload an event cover image
              </div>
            )}
            {isUploadingCoverImage ? (
              <div className="absolute inset-0 grid place-items-center bg-surface/70">
                <LoaderCircle className="size-7 animate-spin text-brand" aria-hidden="true" />
              </div>
            ) : null}
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <label
              aria-busy={isUploadingCoverImage}
              className={`action-button inline-flex h-11 cursor-pointer items-center justify-center gap-2 rounded-full bg-action px-4 text-sm font-medium text-action-foreground ${
                isSaving || isUploadingCoverImage ? "pointer-events-none opacity-60" : ""
              }`}
            >
              {isUploadingCoverImage ? (
                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <ImagePlus className="size-4" aria-hidden="true" />
              )}
              {eventForm.coverImage ? "Replace image" : "Upload image"}
              <input
                className="sr-only"
                type="file"
                accept={SUPPORTED_EVENT_IMAGE_TYPES.join(",")}
                onChange={onUploadCoverImage}
                disabled={isSaving || isUploadingCoverImage}
              />
            </label>
            {eventForm.coverImage ? (
              <button
                className="inline-flex h-11 items-center justify-center rounded-full border border-line/8 px-4 text-sm font-medium text-ink-600 disabled:cursor-not-allowed disabled:opacity-60"
                type="button"
                onClick={() => setEventForm((current) => ({ ...current, coverImage: "" }))}
                disabled={isSaving || isUploadingCoverImage}
              >
                Remove
              </button>
            ) : null}
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <input
            className="h-12 rounded-full border border-line/8 px-4 text-sm outline-none focus:border-brand focus:ring-1 focus:ring-brand"
            placeholder="Venue"
            value={eventForm.venue}
            onChange={(inputEvent) =>
              setEventForm((current) => ({ ...current, venue: inputEvent.target.value }))
            }
            minLength={2}
            maxLength={EVENT_VENUE_MAX_LENGTH}
            required
          />
          <select
            className="h-12 rounded-full border border-line/8 px-4 text-sm outline-none focus:border-brand focus:ring-1 focus:ring-brand"
            value={eventForm.state}
            onChange={(inputEvent) =>
              setEventForm((current) => ({
                ...current,
                state: inputEvent.target.value,
                city: "",
              }))
            }
            required
          >
            <option value="" disabled>
              Choose state
            </option>
            {eventStateOptions.map((state) => (
              <option key={state} value={state}>
                {state}
              </option>
            ))}
          </select>
        </div>
        <select
          className="h-12 rounded-full border border-line/8 px-4 text-sm outline-none focus:border-brand focus:ring-1 focus:ring-brand"
          value={eventForm.city}
          onChange={(inputEvent) =>
            setEventForm((current) => ({ ...current, city: inputEvent.target.value }))
          }
          disabled={!eventForm.state}
          required
        >
          <option value="" disabled>
            {eventForm.state ? "Choose city" : "Choose state first"}
          </option>
          {eventCityOptions.map((city) => (
            <option key={city} value={city}>
              {city}
            </option>
          ))}
        </select>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1 text-xs font-semibold uppercase tracking-[0.08em] text-ink-400">
            Starts
            <input
              className="h-12 rounded-full border border-line/8 px-4 text-sm font-medium normal-case tracking-normal text-ink outline-none focus:border-brand focus:ring-1 focus:ring-brand"
              type="datetime-local"
              value={eventForm.startsAt}
              onChange={(inputEvent) =>
                setEventForm((current) => ({ ...current, startsAt: inputEvent.target.value }))
              }
              required
            />
          </label>
          <label className="grid gap-1 text-xs font-semibold uppercase tracking-[0.08em] text-ink-400">
            Ends
            <input
              className="h-12 rounded-full border border-line/8 px-4 text-sm font-medium normal-case tracking-normal text-ink outline-none focus:border-brand focus:ring-1 focus:ring-brand"
              type="datetime-local"
              value={eventForm.endsAt}
              onChange={(inputEvent) =>
                setEventForm((current) => ({ ...current, endsAt: inputEvent.target.value }))
              }
            />
          </label>
        </div>
        <label className="grid gap-1 text-xs font-semibold uppercase tracking-[0.08em] text-ink-400">
          Status
          {isEditingLockedEvent && editingEvent ? (
            <div className="flex h-12 items-center rounded-full border border-line/8 bg-surface-muted px-4 text-sm font-medium normal-case tracking-normal text-ink-600">
              {
                eventStatusLabels[
                  editingEvent.status === "PUBLISHED" && hasEventEnded(editingEvent)
                    ? "COMPLETED"
                    : editingEvent.status
                ]
              }
            </div>
          ) : (
            <select
              className="h-12 rounded-full border border-line/8 px-4 text-sm outline-none focus:border-brand focus:ring-1 focus:ring-brand"
              value={eventForm.status}
              onChange={(inputEvent) =>
                setEventForm((current) => ({
                  ...current,
                  status: inputEvent.target.value as EventStatus,
                }))
              }
            >
              {(isEditing ? editableEventStatuses : creatableEventStatuses).map((status) => (
                <option key={status} value={status}>
                  {eventStatusLabels[status]}
                </option>
              ))}
            </select>
          )}
        </label>
        <div className="rounded-[20px] border border-line/8 p-4">
          <h3 className="text-sm font-semibold text-ink">Ticket tiers</h3>
          <p className="mt-1 text-xs leading-5 text-ink-600">Set prices for Early Bird, Regular or VIP. Leave unused options blank. If every price is empty, the event is free.</p>
          <div className="mt-4 grid gap-4">
            {INDIVIDUAL_TICKET_TIER_NAMES.map((name) => <TicketTierFields key={name} name={name} eventForm={eventForm} setEventForm={setEventForm} />)}
          </div>
        </div>
        <div className="rounded-[20px] border border-line/8 p-4">
          <h3 className="text-sm font-semibold text-ink">Tables</h3>
          <p className="mt-1 text-xs leading-5 text-ink-600">Set a price for each size you want to sell. Prices are for a whole table. Capacity and purchase limits are measured in tables.</p>
          <div className="mt-4 grid gap-4">
            {TABLE_TICKET_TIER_NAMES.map((name) => <TicketTierFields key={name} name={name} eventForm={eventForm} setEventForm={setEventForm} />)}
            {editingEvent && getEventTicketTypes(editingEvent).some((tier) => tier.name === "Tables") ? (
              <TicketTierFields name="Tables" eventForm={eventForm} setEventForm={setEventForm} />
            ) : null}
          </div>
        </div>
        <div className="rounded-[20px] border border-line/8 p-4">
          <span className="block text-sm font-semibold text-ink">Guest booking</span>
          <span className="mt-1 block text-xs leading-5 text-ink-600">
            Free events automatically allow verified-email guest booking. Buying a paid ticket requires a free account.
          </span>
        </div>
      </div>

      <ActionButton
        isLoading={isSaving || isUploadingCoverImage} icon={<Save className="size-4" aria-hidden="true" />}
        className="mt-4 inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-action px-5 text-sm font-medium text-action-foreground disabled:cursor-not-allowed disabled:opacity-60"
        disabled={isSaving || isUploadingCoverImage}
      >
        {isUploadingCoverImage ? "Uploading image" : isEditing ? "Save event" : "Create event"}
      </ActionButton>
      {canCancelEditingEvent ? (
        <button
          className="mt-3 inline-flex h-12 w-full items-center justify-center gap-2 rounded-full border border-danger-border px-5 text-sm font-medium text-danger hover:bg-danger-tint disabled:cursor-not-allowed disabled:opacity-60"
          type="button"
          onClick={onRequestCancellation}
          disabled={isSaving || isUploadingCoverImage || isCancellingEvent}
        >
          Cancel event
        </button>
      ) : null}
    </form>
  );
}

function TicketTierFields({ name, eventForm, setEventForm }: {
  name: EventTicketTierName;
  eventForm: AdminEventFormState;
  setEventForm: Dispatch<SetStateAction<AdminEventFormState>>;
}) {
  const tier = eventForm.ticketTiers[name];
  const table = isTableTicketTier(name);
  const update = (field: keyof typeof tier, value: string) => setEventForm((current) => ({
    ...current, ticketTiers: { ...current.ticketTiers, [name]: { ...current.ticketTiers[name], [field]: value } },
  }));
  const fields = [
    { key: "priceNaira", label: table ? "Price per table (₦)" : "Price (₦)", min: 0, step: 100, placeholder: "Not offered" },
    { key: "capacity", label: table ? "Tables available" : "Capacity", min: 1, step: 1, placeholder: "Capacity" },
    { key: "maxTicketsPerUser", label: table ? "Max tables per person" : "Max per person", min: 1, step: 1, placeholder: "Max" },
  ] as const;
  return <fieldset aria-label={name} className="min-w-0 rounded-2xl bg-surface-muted p-3">
    <legend className="float-left w-full text-sm font-semibold text-ink">{name === "Tables" ? "Tables (existing option)" : name}</legend>
    <div className="clear-both grid gap-3 pt-3 sm:grid-cols-3 sm:items-end">
      {fields.map((field) => <label key={field.key} className="grid min-w-0 gap-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-400">
        {field.label}
        <input className="h-11 min-w-0 w-full rounded-full border border-line/8 bg-surface px-4 text-sm font-medium normal-case tracking-normal text-ink outline-none focus:border-brand focus:ring-1 focus:ring-brand"
          min={field.min} step={field.step} type="number" placeholder={field.placeholder} value={tier[field.key]}
          onChange={(event) => update(field.key, event.target.value)} required={field.key !== "priceNaira"} />
      </label>)}
    </div>
  </fieldset>;
}
