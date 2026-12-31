/** What a client may ask /api/push/send to announce. The server writes the words. */
export type PushEvent =
  | { kind: "friend-request"; toUserId: string }
  | { kind: "game-invite"; toUserId: string; roomCode: string };

/** The notification the service worker shows. */
export type PushMessage = {
  title: string;
  body: string;
  url: string;
  tag: string;
};
