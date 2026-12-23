// Transport grace is bounded by the member's reconnect window and session
// expiry. Ordinary disconnected members keep the original short grace.
export const musicReconnectGrace = 5_000;
export const musicListeningGrace = 120_000;
