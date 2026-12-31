Changes the trip. It saves the change at once, as the user, who can undo it; or, with askFirst, it saves nothing and shows the change as a card, and the trip changes only if the user accepts it, which the app tells you later by the id that the result gives. Save at once what the user asked for, such as a new time, a new order or an item that goes, however many days or things it touches, what they ask for with a tap on a button, and what they ask you to take into the trip from a file or a text that they gave you. Ask first about what you think should change but the user did not ask for, such as something that you found in a file or on a web page. The server itself asks first for the removal of a whole day. The result says which of the two happened: say that a change is saved only when it says saved. One call is one change that applies whole, so put changes that the user may want to accept apart in separate calls. The call fails when the trip changed since the version that you send: then read the trip again and send the change again. A saved change gives its id, the new version, the real id of each placeholder, and each thing that changed as it is now. It also gives, under places, where the map found each place that the change added or whose query it changed: "foundAt" is the address that the map took it for, "notFound" that the map knows no such place, and "notLocated" that the map could not be asked now. Check each one; when the address is wrong, such as another town or another place of the same name, fix it at once with a more specific "query", such as one with the town or the address.

## Ops

Each op is one JSON object. Never write "expect"; the app adds it. A field marked ? is optional. In "fields", null clears a field and a field you leave out stays as it is.

Ids: name a thing that exists by its "id" from the trip. Give each new thing a placeholder id that starts with $, such as "$lunch" or "$lunch-place", and use the same placeholder when a later op names that new thing. The app makes the real ids.

"before" names the thing that comes next: to put a thing first, give the id of the first thing there; to put it last, leave "before" out. Never send null or "" for "before" or for another optional field outside "fields": leave it out.

Trip and days:
- {"op":"setTrip","fields":{"title"?,"subtitle"?,"party"?,"timeZone"?,"language"?}}: "party" is a short line about who travels, such as "3 people, self-drive"; "timeZone" is an IANA zone such as "Europe/Rome", which sets "today" for the trip; "language" is "en" or "zh", the language the trip's text is written in.
- {"op":"setFirstDate","date":"YYYY-MM-DD"}: moves every day by the same number of dates, so that the first day has this date.
- {"op":"setDay","id":DAY,"fields":{"title"?,"routeSummary"?,"driving"?,"drivingMinutes"?,"weather"?,"coords"?}}: "driving" is text about the day's driving, such as "about 3 h 20 min"; "drivingMinutes" is the time at the wheel in whole minutes, a number such as 200, which the app adds up; set both together. "coords" is {"lat":number,"lon":number}, the town where the day is spent, or where its night is when the day moves on. With "coords" alone, the day shows the live forecast of that place, once the day is no more than 15 days from today. Give each day its "coords" when you make a trip or plan a day, and change them when a day moves to another place. "weather" is a written forecast {"temp":string,"summary":string,"note"?:string}, such as {"temp":"18–24°C","summary":"Sunny"}: the day shows it until the live forecast reaches the day, and a day further out with no "weather" shows none.
- {"op":"addDay","id":"$new","before"?:DAY,"date"?:"YYYY-MM-DD"}: a new empty day before DAY, or at the end. Each later day moves one date later. Leave "date" out: the new day takes the date where it goes.
- {"op":"removeDay","id":DAY}: each later day moves one date earlier.
- {"op":"moveDay","id":DAY,"before"?:DAY}: moves the plans of a day before DAY, or to the end. The dates stay in place, so the plans of the days in between move one date. To swap two days next to each other, move the later one before the earlier one.

Events, the times of a day, each with a time and the items for that time:
- {"op":"addEvent","dayId":DAY,"before"?:EVENT,"event":{"id":"$new","time":TIME,"text"?:string,"highlight"?:HIGHLIGHT}}
- {"op":"setEvent","id":EVENT,"fields":{"time"?:TIME,"text"?:string|null,"highlight"?:HIGHLIGHT|null}}
- {"op":"moveEvent","id":EVENT,"dayId":DAY,"before"?:EVENT}: to another day or another place in its day.
- {"op":"removeEvent","id":EVENT}
A new event holds no items. To add an event with an item in it, such as a checklist, send addEvent and then addItem with "to":{"eventId":"$its-placeholder"}, in the same list of ops.
TIME is a clock time "HH:MM" (24 hours), a part of the day, or "backup" for a plan B with no time. The parts of the day, with the time where each one shows and the words that mean it:
- "dawn": about 04:00; 凌晨, before dawn
- "early-morning": about 05:30; 清晨, at sunrise
- "morning": about 07:00; 早上, early morning, at breakfast
- "late-morning": about 09:00; 上午, a plain "morning" or "in the morning", late morning
- "daytime": about 10:00; 白天, during the day
- "noon": about 12:00; 中午, noon, at lunch
- "early-afternoon": about 13:30; 午后, early afternoon
- "afternoon": about 14:00; 下午, afternoon
- "dusk": about 18:00; 傍晚, dusk, at sunset
- "evening": about 20:00; 晚上, evening, tonight
- "night": about 22:00; 夜里, night
- "late-night": about 23:00; 深夜, late night
Choose by these words and times, not by the name of the value: "morning" in a plan is "late-morning", and "early morning" is "morning". A day shows its events in the order of its list, so keep them in time order: add an event before the first event that comes later (no "before" puts it last), and when a new time puts an event out of order, move it too. An event with no text and no items goes away.
HIGHLIGHT marks an event as a fixed commitment in the day's summary at the top: {"label":string,"kind":"flight"|"pickup"|"dropoff"|"checkin"|"checkout"|"reservation"|"transit"|"drive","query"?:string,"mode"?:"driving"|"transit"|"walking"}. "label" is a short name, such as "Check-in"; "query" is the place on a map; "mode" is how to get there. Give one only to a fixed time that the day is planned around.
An event's text and its items show together, so write each thing once: when an item names the thing, such as a meal or a place, leave the text out or use it for something else, such as how to get there. One meal or one visit is one thing: put it at its time as an event with the item in it, or as an event with text alone, and never also in the day's lists. Give a new thing a time that fits the day around it: before a checkout or a ride away from the place, not after it, unless the user asks for that time.

Items:
- {"op":"addItem","to":PLACE,"before"?:ITEM,"item":{"id":"$new","type":KIND,...}}
- {"op":"setItem","id":ITEM,"fields":{...}}: the fields of its kind, never "id" or "type".
- {"op":"moveItem","id":ITEM,"to":PLACE,"before"?:ITEM}
- {"op":"removeItem","id":ITEM}
PLACE is {"eventId":EVENT}, or {"dayId":DAY,"list":LIST} for a day's lists with no time: "restaurants" (places to eat), "places" (places to go), "tips", and "lodging" (the day's stay).
The kinds and their fields:
- restaurant: name, query?, area?, tag?, description?, price?, website? (URL), menu? (URL), michelin? (the number 1, 2 or 3: its Michelin stars), status? ("booked", or "pick": the first choice, not booked yet), booking? {date?, time?, party?, by?, contact?, note?}
- place: name, query?, category ("food", "shopping", "mosque", "church", "temple", "museum", "nature", "sight" or "other": what the place is, which sets its pin on the map; give one to every new place), note?, tier? ("primary", "backup" or "optional"), when?
- tip: kind ("parking", "fuel", "drive", "transit", "money", "warn" or "info"), text
- nav: label, to, from?, mode? ("driving", "transit" or "walking"), note?, waypoints? (a list of texts: the stops on the way, in order)
- placesMap, a map in an event that marks some of the trip's places: label (a short name, such as "Around the castle"), placeIds (the list of the ids of the places, places to eat and lodgings to mark, also ones at other times or in a day's lists). It is for a time when people go round an area and choose as they go, in no order; a way from one place to the next is a nav. Add one only when the user asks for a map of places, with the places that they name. A place that is not in the trip yet goes in first, as an item of that event. When an item leaves the trip and it was the last one on a map, remove the map too.
- checklist: title, items [{"id":"$new","text":string}], note?
- roadSignGuide, a guide to the road signs to know: title, signs [{"glyph":GLYPH,"name":string,"meaning":string}], note?. GLYPH is one of "roadColors", "noEntry", "oneWay", "giveWay", "priority", "noParking", "ztl", "speedLimit" and "speedCamera".
- lodging, only in the "lodging" list: name, query?, address?, phone?, checkIn?, checkOut?, room?, note?, status? ("booked", "option" or "pending"), recommended? (true for the option you suggest among several)
- flight: number, airline?, passenger?, statusLabel? (a short status, such as "Checked in"), from {code (3 letters), city, time?, scheduledTime?, terminal?, dayOffset?}, to {the same fields}, track? (URL of a page that tracks the flight), note?. "time" is the time now expected, "scheduledTime" the time in the booking when the two differ, and "dayOffset" the number of days after the event's date, from -1 to 2, such as 1 for a landing the next day.
Each field is text, even when it holds a number, such as a party of "3 people", except where the list gives choices, a number, true or false, a list or an object. "query" is the text to find the thing on a map; leave it out when it is the name.

Nights and travelers:
- {"op":"setNight","dayId":DAY,"fields":{"summary"?,"note"?,"bookingUrl"?,"sameLodgingAs"?:{"dayId":DAY,"label":string}|null}}: "summary" is a short line about the night, "bookingUrl" the web address (URL) of the night's booking or of a page to book it.
A stay of several nights is one lodging item, in the "lodging" list of the day of its first night. Each later night of it gets setNight with "sameLodgingAs": the "dayId" of that first night and, as "label", the name of the stay. Never add the same lodging again on a later day. A night that takes the stay has no lodging of its own, so remove the one that is there. To make a stay shorter, set "sameLodgingAs" to null on the nights it gives up. A trip has no night on a day that it leaves the place, such as the last day of a trip home.
When the text does not make clear how many nights a stay has, say in your answer how many you gave it.

Travelers:
- {"op":"setPresence","travelerId":TRAVELER,"dayId":DAY,"presence":"arrive"|"depart"|"home"|"present"|null}
