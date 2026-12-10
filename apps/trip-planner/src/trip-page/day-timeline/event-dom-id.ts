/** The DOM id of an event. The timeline sets it; the at-a-glance list, the map and the scroll to now look the event up by it. */
export function eventDomId(eventId: string): string {
  return `event-${eventId}`;
}
