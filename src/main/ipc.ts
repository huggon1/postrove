import * as electron from "electron";
import { ipcErrorCode } from "../shared/ipc-errors";

export function isMainFrame(
  event: electron.IpcMainInvokeEvent,
  expected: string,
) {
  return (
    !!event.senderFrame &&
    event.senderFrame === event.sender.mainFrame &&
    event.senderFrame.url === expected
  );
}

type Listener = (
  event: electron.IpcMainInvokeEvent,
  ...args: unknown[]
) => unknown;

export function handle(channel: string, listener: Listener) {
  electron.ipcMain.handle(channel, async (event, ...args) => {
    const reply = await listener(event, ...args);
    return reply &&
      typeof reply === "object" &&
      "ok" in reply &&
      reply.ok === false &&
      "message" in reply &&
      typeof reply.message === "string"
      ? { ...reply, code: ipcErrorCode(reply.message) }
      : reply;
  });
}

type Action = (...args: unknown[]) => unknown;
type Errors = {
  invalid: string;
  arguments?: string;
  failed: string | ((error: unknown) => string);
};

/** Use only fixed-arity handlers here. Validate payload values inside each operation. */
export function requestHandler(
  expected: string,
  action: Action,
  errors: Errors,
): Listener {
  return async (event, ...args) => {
    if (!isMainFrame(event, expected))
      return { ok: false, message: errors.invalid };
    if (args.length !== action.length)
      return { ok: false, message: errors.arguments ?? errors.invalid };
    try {
      return { ok: true, value: await action(...args) };
    } catch (error) {
      const message =
        typeof errors.failed === "string"
          ? errors.failed
          : errors.failed(error);
      return { ok: false, message: message.slice(0, 500) };
    }
  };
}

export function requests<C extends Record<string, string>>(
  expected: string,
  channels: C,
  actions: { [K in keyof C]: Action },
  errors: Errors,
) {
  for (const key of Object.keys(channels) as Array<keyof C>)
    handle(channels[key], requestHandler(expected, actions[key], errors));
}
