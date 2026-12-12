import { requests } from "../../ipc";
import { z } from "zod";
import { taskChannels } from "../../../shared/ipc-contracts";
import type {
  TaskActivity,
  TaskSnapshot,
} from "../../../shared/task-contracts";

interface TaskViewService {
  snapshots(): TaskSnapshot[];
  activities(taskId: string): TaskActivity[];
}

export function registerTaskIpc(service: TaskViewService, expected: string) {
  requests(
    expected,
    taskChannels,
    {
      snapshots: () => service.snapshots(),
      activities: (id) => service.activities(z.string().uuid().parse(id)),
    },
    {
      invalid: "无效的任务请求",
      failed: (error) =>
        error instanceof Error ? error.message : "任务状态读取失败",
    },
  );
}
