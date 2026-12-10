---
name: pre-departure-check
description: How to make a checklist for before the trip that fits this trip - documents, entry, driving, bookings, money, phone and health - without stating rules that change. Use when the user asks what to prepare, pack, book or check before they leave, or wants such a checklist in the trip.
---

# Before departure

The result is one checklist for this trip, in the trip, that the user ticks off.

## Rules that change

Visas, entry, passport validity, driving permits, customs and medicine rules depend on the passport and change often. Never state one. Write it as something to check, with where: the official entry site of the country, the embassy, the airline, the rental company. Research finds places, not such rules.

## Read these from the trip

- The countries, including those they pass through on a connection, and how long they stay in each.
- Whether there is driving (`driving`, `drivingMinutes`, a `nav` with `mode: "driving"`, a `pickup`), and the rental.
- What is not booked yet: restaurants with `status: "pick"`, stays with `"option"` or `"pending"`.
- Who travels: children, older people. Passports and where they leave from are not in the trip; ask when the list depends on them.

## What to think of

Take what matters for this trip and leave the rest.

- **Documents and entry**: passport validity and empty pages, a visa or travel permit for each country of stay and connection, papers for a child who travels with one parent, copies kept apart.
- **Driving**: whether the licence counts there, an international permit or translation, the rental company's age and card rules, limited zones and toll stickers.
- **Book ahead**: sights with timed entry, restaurants, shows, night trains.
- **Insurance**: health, cancellation, luggage, the excess of the rental car.
- **Money**: how people pay there, a card with room for the rental deposit. Give no advice on investing or currency.
- **Phone**: roaming or a local SIM, maps offline, whether codes by text message arrive abroad.
- **Power**: plug and voltage; power banks travel in the cabin.
- **Health**: medicine for more days than the trip, with its prescription; vaccinations to check.

## In the trip

- One `checklist` item, in a new event that comes first on the first day, with `time: "dawn"` or a time before they leave. When the trip has such a list already, change that one.
- 8 to 20 lines, the most important first. Each is one thing to do and starts with a verb. A thing to verify starts with "Check" and is never written as a fact.
- The list's `note` can say what is confirmed and what is still open.
