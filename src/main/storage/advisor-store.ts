import {
  advisorSettingsSchema,
  saveAdvisorSettingsSchema,
  type AdvisorSettings,
} from "../../shared/advisor-contracts";
import { JsonStore } from "./json-store";

export class AdvisorStore extends JsonStore<AdvisorSettings> {
  constructor(file: string) {
    super(
      file,
      advisorSettingsSchema,
      { version: 1, enabled: [] },
      "Advisor settings could not be read; original file retained",
    );
  }
  async open(migrated: AdvisorSettings["enabled"] = []) {
    if (!(await this.read())) await this.save({ enabled: migrated });
  }
  view() {
    return this.snapshot();
  }
  async save(raw: unknown) {
    const { enabled } = saveAdvisorSettingsSchema.parse(raw);
    await this.update((state) => {
      state.enabled = enabled;
    });
    return this.view();
  }
}
