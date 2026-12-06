export interface LivestreamStatusChangedEvent {
  livestreamId: string;
  status: 'LIVE' | 'ENDED';
  startedAt: string | null;
  endedAt: string | null;
}
