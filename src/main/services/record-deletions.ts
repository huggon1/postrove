import { randomUUID } from "node:crypto";
import { JsonStore } from "../storage/json-store";
import {
  deletionStateSchema,
  type RecordRef,
  type RecordDeletion,
} from "../../shared/deletion-contracts";

type Index = {
  tasks: Map<string, string>;
  search: Map<string, string>;
  parsed: Map<string, string>;
};
const key = ({ kind, id }: RecordRef) => `${kind}/${id}`;
const pending = (operation: RecordDeletion) =>
  Date.parse(operation.expiresAt) > Date.now();
const ended = (state: string) =>
  ["completed", "cancelled", "failed"].includes(state);

// Visibility is independent of execution, receipts and immutable result files.
export class RecordDeletions {
  private store;
  private hiddenIds = new Set<string>();
  constructor(
    file: string,
    private changed: () => void,
    private index: () => Index,
    private stop: (taskId: string) => Promise<void>,
  ) {
    this.store = new JsonStore(
      file,
      deletionStateSchema,
      { version: 1, hidden: [], undo: [] },
      "Deletion history could not be read; original file retained",
    );
  }

  async open() {
    await this.store.open();
    this.reindex();
  }
  private reindex() {
    this.hiddenIds = this.store.snapshot(
      ({ hidden }) => new Set(hidden.map(key)),
    );
  }
  hidden(kind: RecordRef["kind"], id: string) {
    return this.hiddenIds.has(key({ kind, id }));
  }
  pending() {
    return this.store.snapshot(({ undo }) => undo.filter(pending));
  }

  async delete(
    records: RecordRef[] | "ended",
  ): Promise<RecordDeletion | undefined> {
    let operation: RecordDeletion | undefined;
    await this.store.update(async (state) => {
      const index = this.index();
      const refs: RecordRef[] =
        records === "ended"
          ? [...index.tasks]
              .filter(([, status]) => ended(status))
              .map(([id]) => ({ kind: "task", id }))
          : records;
      const unique = new Map(refs.map((ref) => [key(ref), ref]));
      for (const ref of state.hidden) unique.delete(key(ref));
      if (!unique.size) return;
      const active = new Set<string>();
      for (const { kind, id } of unique.values()) {
        const taskId = kind === "task" ? id : index[kind].get(id);
        const status = taskId && index.tasks.get(taskId);
        if (!taskId || !status) throw new Error("记录不存在");
        if (!ended(status)) active.add(taskId);
      }
      // A failed Stop leaves visibility intact. Undo never starts another run.
      for (const taskId of active) await this.stop(taskId);
      operation = {
        operationId: randomUUID(),
        records: [...unique.values()],
        expiresAt: new Date(Date.now() + 8000).toISOString(),
      };
      state.hidden = state.hidden.concat(operation.records);
      state.undo = [...state.undo.filter(pending), operation];
    });
    if (operation) {
      this.reindex();
      this.changed();
    }
    return operation;
  }

  async undo(operationId: string) {
    await this.store.update((state) => {
      const operation = state.undo.find(
        (item) => item.operationId === operationId && pending(item),
      );
      if (!operation) throw new Error("撤销时间已结束");
      const restored = new Set(operation.records.map(key));
      state.hidden = state.hidden.filter((ref) => !restored.has(key(ref)));
      state.undo = state.undo.filter(
        (item) => item !== operation && pending(item),
      );
    });
    this.reindex();
    this.changed();
  }
}
