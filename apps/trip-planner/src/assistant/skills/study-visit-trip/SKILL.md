---
name: study-visit-trip
description: How to plan visits to companies, farms, schools, projects or institutions - fixed appointments, contacts, the group's transport, and time for notes and follow-up. Use with the planning guide when the trip is a study tour, site visit, business inspection or field trip.
---

# Study visit

A visit has a purpose, a contact and a fixed time, and it must bring something back. Being late costs far more than on a holiday.

What can change the plan: what they must bring back, which visits are agreed and with whom, how many people and whether there is an interpreter, how they get around, and formal meetings or dinners.

## A day

- One visit in the morning and one in the afternoon, three at most, along one line on the map.
- The way plus at least 30 minutes between two visits.
- 15 to 30 minutes for notes right after each, and time in the evening to sort the notes and prepare the next day.
- Tourism fits in the gaps that the visits leave.

## What only the host can confirm

The exact time, address, entrance and parking; registration and identity papers; photos; dress and safety rules; the contact and a second one. Until it is confirmed, the trip says "to be confirmed".

## In the trip

- Each visit is a moment with its clock time, `highlight.kind: "reservation"` and the address as `highlight.query`. Its text says whom they visit and why; a `place` item holds the institution, with the contact in its `note` when the person gave it.
- What to bring and what to ask is a `checklist` in that moment.
- The way between visits is a `nav` item; the time when the group meets is a moment.
- A work meal is a `dining` item with `booking.party`, `status: "booked"` when it is.
- Time for notes is a moment in the plan.
- The last day keeps half a day to sum up, with a `checklist` of findings, follow-ups and thanks to send.

## When a visit moves

Find the visits and ways before and after that it affects, and propose them in one change. The time of a visit that falls out goes to one not yet placed or to notes, not to tourism. Remind the person to tell the group and the contacts.
