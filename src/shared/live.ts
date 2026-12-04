import type { MatchDTO, PlayerPublicDTO } from './types.ts';

/**
 * Live layer contract: REST stays authoritative for every action; this is the
 * push channel (Bun WebSocket) that streams updates to authenticated clients.
 * One socket per device, authenticated with the session token.
 */

export interface FriendDTO {
  id: string;
  name: string;
  online: boolean;
  lastSeenAt: number;
  /** Unread chat messages from this friend. */
  unread: number;
}

export interface IncomingRequestDTO {
  id: string;
  from: PlayerPublicDTO;
  createdAt: number;
}

export interface OutgoingRequestDTO {
  id: string;
  to: PlayerPublicDTO;
  createdAt: number;
}

export interface ChallengeInfoDTO {
  id: string;
  status: 'pending' | 'accepted' | 'declined';
  matchId: string | null;
}

export interface ChatMessageDTO {
  id: string;
  senderId: string;
  recipientId: string;
  body: string;
  /** Present when this message carries a duel challenge; status is live. */
  challenge: ChallengeInfoDTO | null;
  createdAt: number;
  readAt: number | null;
}

export type NotificationKind = 'friend_request' | 'duel_challenge';

export interface NotificationDTO {
  id: string;
  kind: NotificationKind;
  /** friend_request: { requestId, fromId, fromName } — duel_challenge: { challengeId, fromId, fromName } */
  payload: Record<string, unknown>;
  createdAt: number;
  readAt: number | null;
}

export interface ChallengeDTO {
  id: string;
  from: PlayerPublicDTO;
  to: PlayerPublicDTO;
  status: 'pending' | 'accepted' | 'declined';
  matchId: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface AuthResponseDTO {
  player: PlayerPublicDTO;
  token: string;
  totpEnabled: boolean;
}

export interface InboxDTO {
  notifications: NotificationDTO[];
  unreadCount: number;
}

export type LiveClientMessage = { type: 'ping'; sentAt: number };

export type LiveServerMessage =
  | { type: 'hello'; player: PlayerPublicDTO; serverTime: string }
  | { type: 'pong'; sentAt: number; serverTime: string }
  | { type: 'match'; match: MatchDTO }
  | { type: 'chat'; message: ChatMessageDTO }
  | { type: 'challenge'; challenge: ChallengeDTO }
  | { type: 'inbox' }
  | { type: 'friends' }
  | { type: 'presence'; playerId: string; online: boolean }
  | { type: 'error'; message: string };
