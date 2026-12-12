import { taskStateSchema, type TaskState } from "../../shared/task-contracts";
import { JsonStore } from "./json-store";

export class TaskStore extends JsonStore<TaskState> {
  constructor(file: string) {
    super(
      file,
      taskStateSchema,
      { version: 1, tasks: [], activities: [] },
      "任务数据无法读取，原文件已保留",
    );
  }
}
