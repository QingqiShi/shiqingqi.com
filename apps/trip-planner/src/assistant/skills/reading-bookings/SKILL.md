---
name: reading-bookings
description: How to read a booking confirmation for a flight, stay, car or train without mistakes, and where each of its fields goes in the trip. Use when the user gives a booking, as text, a screenshot or a PDF, and it should go into the trip or be checked against it.
---

# Reading a booking

One wrong date makes the whole day wrong, so check before you write. Copy names, addresses and numbers as the booking has them. Write only fields that it has; what is cut off, unclear or can be read in two ways stays empty, and you ask.

## What is easy to read wrong

- **Date order.** `03/04/2027` is 4 March in the US and 3 April in most of Europe. The weekday, the language and the country of the company can settle it; when they do not, ask.
- **12-hour times.** `12:30 AM` is `00:30`, `12:30 PM` is `12:30`.
- **The next day.** Night flights and trains often land a day later, shown by `+1` or only by a date.
- **Local times.** Each time is local to its place: a departure to where it leaves, an arrival to where it lands. Write it as it is, and never move it to the trip's time zone.
- **Nights.** Checkout date minus check-in date is the number of nights. When the booking says another number, stop and ask.
- **The neighbouring days.** Compare with the stays of the days before and after: no night with two stays, and none without one.
- **Pick-up and return** of a car can be in different places.
- **Numbers.** A confirmation number, a booking reference (PNR) and an e-ticket number are different things.
- **Status.** A booking on a waiting list, unpaid or not yet confirmed is `pending`, not `booked`.

## Flight

On the departure day, an event at the departure time with `highlight.kind: "flight"` and the flight number as its label, holding a `flight` item. An arrival a day later is `to.dayOffset: 1`; the flight stays on the day it leaves. The booking reference and the luggage go in `note`. The e-ticket number is not needed. Each leg of a connection is its own `flight` item; a connection that looks short gets a `tip` of kind `warn`. Passengers who are travelers of the trip go by the trip's names.

## Stay

On the day of arrival, a `lodging` item with `status: "booked"`; the confirmation number, breakfast and the cancellation deadline go in its `note`. Each later night takes the stay with `sameLodgingAs`, and the day of checkout does not unless they sleep there. An event with `highlight.kind: "checkin"` on the first day, and one with `"checkout"` when something else is planned on the last.

## Car

An event at the pick-up with `highlight.kind: "pickup"` and the place as `highlight.query`, and the same with `"dropoff"` at the return. The confirmation number, the car and the fuel and deposit rules go in the event's text or a `tip` of kind `drive`. A pick-up at an airport needs time after the landing; when there is none, add a `tip` of kind `warn`.

## Train or coach

There is no item for a train. Make an event at the departure time with `highlight.kind: "transit"` and the train number as its label, holding a `nav` item with `mode: "transit"`, the full station names in `from` and `to`, and the train, coach, seat, arrival time and order number in `note`. An arrival on the next day is in the `note` and has an event on that day.

## Afterwards

Say in a sentence or two what you put where and what they should check. When the booking conflicts with the trip, such as another flight time or stay, name the conflict and propose the replacement.
