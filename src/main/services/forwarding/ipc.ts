import { handle } from "../../ipc";
import { shell } from "electron";
import { z } from "zod";
import { forwardingChannels } from "../../../shared/ipc-contracts";
import { webUrlSchema } from "../../../shared/source-contracts";
import type { ForwardingPipelineService } from "./service";

function isMainFrame(event: Electron.IpcMainInvokeEvent, expected: string) {
  return (
    !!event.senderFrame &&
    event.senderFrame === event.sender.mainFrame &&
    event.senderFrame.url === expected
  );
}

export function registerForwardingIpc(
  service: ForwardingPipelineService,
  expected: string,
  hidden: (materialId: string) => boolean = () => false,
) {
  for (const channel of Object.values(forwardingChannels))
    handle(channel, async (event, ...args: unknown[]) => {
      const listing = channel === forwardingChannels.tasks;
      if (
        !isMainFrame(event, expected) ||
        (listing ? args.length > 1 : args.length !== 1)
      )
        return { ok: false, message: "无效的转发请求" };

      try {
        let value: unknown;
        if (listing) {
          value = args.length
            ? service.readingTasks(
                new Set(z.array(z.string().max(256)).parse(args[0])),
                hidden,
              )
            : service.list().filter((r) => !hidden(r.materialId));
        } else if (channel === forwardingChannels.task) {
          const detail = service.read(z.string().uuid().parse(args[0]));
          if (hidden(detail.task.materialId)) throw new Error("Result deleted");
          value = detail;
        } else if (channel === forwardingChannels.add) {
          value = await service.submit(
            z.string().min(1).max(4096).parse(args[0]),
          );
        } else if (channel === forwardingChannels.retry) {
          await service.retry(z.string().uuid().parse(args[0]));
        } else if (channel === forwardingChannels.cancel) {
          await service.cancel(z.string().uuid().parse(args[0]));
        } else if (channel === forwardingChannels.openSource) {
          const materialId = z.string().uuid().parse(args[0]);
          const task = service
            .list()
            .find((item) => item.materialId === materialId);
          if (!task || hidden(task.materialId))
            throw new Error("转发报告不存在");
          await shell.openExternal(task.target.sourceUrl);
        } else {
          const url = webUrlSchema.parse(args[0]);
          await shell.openExternal(url);
        }
        return { ok: true, value };
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "转发操作未完成";
        return { ok: false, message: message.slice(0, 500) };
      }
    });
}
