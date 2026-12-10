---
name: one-base-trip
description: How to plan a stay that is itself the trip - a resort, beach, island, spa or all-inclusive hotel, or a farm, village or country guesthouse - with quiet days, meals at the stay, and the way in and out. Use with the planning guide when people mainly stay in one place.
---

# A stay that is the trip

The point is to slow down. Arrange the few things that need it and leave the rest of the day empty: an empty afternoon here is right, so do not fill it, and do not assume that they want to go out.

What can change the plan: which place and which meals are included, what they look forward to most, who travels, whether they want to leave the place once or twice, and how they get there.

## A day

- At most one thing with a time: a boat, a spa visit, a special dinner, fruit picking. The rest goes with the weather and the mood.
- Rest in the hottest hours; the evening is for the sunset, a walk or the stars.
- Days out lie between days of rest, not in a row.
- A day of rest still has a `title`, such as "Pool day", so that it looks planned.
- A plan for bad weather, as an event with `time: "backup"` or a place with `tier: "backup"`: what can be done indoors, such as the spa or a town nearby.

## What to settle with the place

These depend on the place and the season, so write them as open questions for the user to ask, and make none up: meals and their times, how many people eat and what they do not eat, activities that need booking or run only in season and their price, the transfer, check-in and how the key is handed over, parking, phone signal.

## The way in and out

- A resort transfer, above all by boat or small plane, often has fixed times tied to the flight. Plan arrival as flight or car, transfer, check-in; plan departure by working back from the flight. Weather stops boats and small planes, so a move between islands and a flight home are on different days.
- To a farm or village, arrive in daylight: the last stretch is hard to find and roads are poor after rain. Put the directions for it in the `note` of the `nav` item or in a `tip` (`drive` or `warn`). Avoid an early flight or a long train on the day they leave.
- Stay at least two to three nights at each place.

## In the trip

- A `lodging` item with the host's phone and address when the user gave them, and with meals, room and how to get there in its `note`. Later nights point to the stay with `sameLodgingAs`.
- Arrival and departure have `highlight.kind: "checkin"` and `"checkout"`.
- What is booked is an event with its clock time and `highlight.kind: "reservation"`; what needs no booking goes in `places` or a `tip` of kind `info`.
- A meal with the host is an event with a `restaurant` item and `booking.party`.
- What to bring to the country (shoes for mud, insect repellent, a torch, cash, medicine, offline maps) is a `checklist` in the event for getting there, limited to what fits these people.
