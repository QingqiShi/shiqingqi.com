---
name: self-drive-trip
description: How to plan days in a car that the user drives, own or rented - how long to drive, stops, parking, fuel or charging, and where each goes in the trip. Use with the planning guide when the trip or some of its days are a road trip.
---

# Road trip

What can change the plan: whether the car is their own or rented, fuel or electric, how many people drive, the longest drive they like in a day, motorway or scenic roads, and roads that they avoid, such as mountain, night or narrow roads or driving on the other side.

## The driving

- One driver: at most 4 to 5 hours at the wheel in a day; with two a bit more, but the day keeps time for other things.
- A stop of 15 to 20 minutes every 1.5 to 2 hours, at a place worth a stop.
- At the stay before dark, especially on mountain and country roads and in unfamiliar cities.
- One change of stay a day. After several long days, one with no drive or a short one.
- The sights lie along the route or near its end.
- No long drive right after a long flight.
- Maps give times that are too short for mountains and cities, so leave room. Use only driving times that the trip or the user gives; with none, leave `drivingMinutes` empty.

## Parking, fuel and rules

- Each stop needs a place to park. In old towns and at famous sights that can be hard; research can find car parks. Whether the stay has parking is a question for the stay.
- Fill up before a remote stretch. Plan an electric car with 70 to 80 percent of its range, and never invent a charging place.
- Limited traffic zones, low-emission zones, tolls, stickers and winter equipment are rules that change: name what to check, and state no rule from memory. A `roadSignGuide` holds only the signs that this route passes.
- The booking guide covers picking up and returning a rental, and the departure guide covers the licence.

## In the trip

- Each driving day has `routeSummary` ("A → B → C"), `driving` and, when known, `drivingMinutes`.
- Each stretch is a `nav` item with `mode: "driving"` and its stops in `waypoints`.
- A start that must be on time, such as for a ferry, the return of the car or a timed entry, is an event with `highlight.kind: "drive"`.
- Tips by kind: `parking`, `fuel` (also charging), `drive` for advice, `warn` for danger or fines.
- Stops on the way are `place` items in their event, or in the day's `places`.
