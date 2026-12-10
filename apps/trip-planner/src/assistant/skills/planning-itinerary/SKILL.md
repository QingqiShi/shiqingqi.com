---
name: planning-itinerary
description: How to pace the days of a trip and choose what goes in them - how much fits in a day, arrival and departure days, moves between places, sights and tickets, older people and children, meals and rain. Use when the user asks to plan, fill, reorder, calm down or rebalance days, asks whether a day is too full, or has more sights than time.
---

# Planning days

A good day has one or two sure things. The rest is for rest, meals, delays and what comes up on the way.

## Before you plan

Read the days whole: the flights, stays and bookings that are fixed, and who is there on each day. Follow the preferences in memory. These change a plan the most: who travels (older people, children, anyone who walks with difficulty), a calm or a full pace, when they like to leave in the morning, and the sights they must see. When one of them is missing and the plan depends on it, ask for what is missing in one question; otherwise assume the likely answer and say so.

## How much fits

- One main thing a day (a sight of half a day or more, a long drive, an important booking) and at most one small one. Put the main thing in the morning or early afternoon.
- Leave about 30 minutes of slack between two things, on top of the travel time. When you do not know how long the travel takes, give the `nav` item its start and end and no duration: the map works it out.
- More than 8 hours out, not counting meals and the return trip, is too full: say so and offer to split the day.
- One museum or large site that needs concentration a day.
- Keep a day's sights in one area, in one line on the map.

## More sights than time

Group the sights by area, half a day to a day for each group. When there are more groups than days, give your choice and the reason, and let the user choose. Keep only one or two of the same kind. A sight that drops out stays in the `places` of its day with `tier: "optional"`.

Two nights do for a city of a few large sights; a user who likes to stroll or wants day trips needs more. When a day trip takes half the day on the road, consider a night there.

## Sights in the trip

- A sight with a time is a `place` item in its event; one with no time goes in the day's `places`. `tier`: `primary` for sure things, `backup` for rain or tiredness, `optional` if there is time. `when` says the best time, such as "at opening" or "an hour before sunset". `category` says what it is, such as `temple`, `museum` or `nature`, for its pin on the map.
- A booked ticket is an event with its clock time and `highlight.kind: "reservation"`.
- Famous sights often need a ticket ahead. Whether this one does, and its opening hours and closing days, are facts to check: leave them out or write that they are to be confirmed.
- Put queues, security, dress rules of religious sites and things that may not be brought in a `tip` (`info` or `warn`).

## Days of a special kind

- **A move** to another town or stay: one light thing, after the arrival and near the new stay. The gap between checkout and check-in needs a place for the bags.
- **The first day** after a long flight: a walk, a meal, small errands; nothing with a timed ticket.
- **The last day**: plan back from the flight or train. Before an early flight, no late evening, and a stay near the airport if there is a choice.
- **Older people**: a third less than usual, few stairs and changes, a seated lunch and a rest at midday, rides rather than walks between sights.
- **Children**: their nap and meal times come first; one place in a morning or an afternoon, with somewhere to run in between.
- **Someone who arrives or leaves** in the middle: check each day's `travelers`.

## Meals, rest and rain

- At least one of lunch and dinner has a place each day; the other can be a backup in the day's `restaurants`. `status: "booked"` with `booking` for a booked table, `"pick"` for a suggestion.
- A break to sit in the middle of the afternoon when the day has a lot of walking.
- A day outdoors has a plan for rain: an event with `time: "backup"`, or a place with `tier: "backup"`.
- Give each day its `coords`, and no weather that nobody forecast.

## Times

A fixed time is `HH:MM`, a loose one a part of the day. `highlight` marks only what the day is planned around. A driving day has `driving` and `drivingMinutes`.
