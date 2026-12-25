import type { BotInboxState, InboxRepository } from "../bots/contracts";
import { inboxProjection } from "../bots/inbox";
import type { TelegramQueuedForwarding } from "./contracts";
import type { TelegramStore } from "./store";

const asBot = ({ telegramMessageKey, ...item }: TelegramQueuedForwarding) => ({
  ...item,
  messageKey: telegramMessageKey,
});
export const telegramView = inboxProjection(asBot);

/** Keep legacy field names on disk. TelegramStore validates the whole draft at commit. */
export function telegramInboxRepository(store: TelegramStore): InboxRepository {
  return {
    deliveries: () => store.snapshot((state) => telegramView(state).deliveries),
    update: (change, updateId) =>
      store.update((state) => {
        const next: BotInboxState = {
          ...state,
          grants: state.grants ?? {},
          queuedForwarding: state.queuedForwarding.map(asBot),
        };
        change(next);
        // Commit the transport cursor in the same atomic replacement as its receipt.
        Object.assign(state, next, {
          pendingChats: next.pendingChats.map(
            ({ senderId: _, ...chat }) => chat,
          ),
          queuedForwarding: next.queuedForwarding.map(
            ({ messageKey, ...item }) => ({
              ...item,
              telegramMessageKey: messageKey,
            }),
          ),
        });
        if (updateId !== undefined)
          state.updateOffset = Math.max(state.updateOffset, updateId + 1);
      }),
  };
}
