export interface AgentsSession {
  sessionId: string;
  userId: string;
  /** The project whose agents the user reads and edits. */
  projectId: string;
}
