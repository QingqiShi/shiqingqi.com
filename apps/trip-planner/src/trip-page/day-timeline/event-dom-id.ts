/** A stable DOM id for an event, shared by the timeline (sets it) and the glance
 *  card / auto-scroll (target it). */
export function eventDomId(eventId: string): string {
  return `event-${eventId}`;
}
