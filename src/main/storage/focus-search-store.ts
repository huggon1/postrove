import { advisorById, legacyAdvisor } from "../../shared/advisor-contracts";
import { normalizeSchedule } from "../../shared/schedules";
import {
  searchStateSchema,
  type SearchState,
} from "../../shared/focus-search-contracts";
import { JsonStore } from "./json-store";

export class FocusSearchStore extends JsonStore<SearchState> {
  constructor(file: string) {
    super(
      file,
      searchStateSchema,
      { version: 1, reports: [], follows: [] },
      "Focus search data could not be read; original file retained",
    );
  }
  async open() {
    await this.read(({ reports, follows }) => {
      for (const report of reports)
        for (const section of report.sections) {
          section.advisorId ??= legacyAdvisor(
            section.platform,
            section.promptLanguage,
          );
          section.connectionId ??= advisorById(section.advisorId).connectionId;
        }
      for (const follow of follows) {
        follow.schedule = normalizeSchedule(
          follow.schedule,
          new Date(follow.createdAt),
        );
        follow.advisorIds ??= follow.platforms.map((platform) =>
          legacyAdvisor(platform),
        );
      }
    });
  }
}
