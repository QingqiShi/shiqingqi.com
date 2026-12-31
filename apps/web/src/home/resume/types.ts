export interface Entry {
  id: string;
  /** The first month, and the month after the last one. Without it, until now. */
  from: number;
  to?: number;
  place: string;
  roles: { title: string; dates: string }[];
  /** What I did, by team when there was more than one. */
  work: { team?: string; points: string[] }[];
}
