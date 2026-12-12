import { readFileSync } from "node:fs";
import { parseFrontmatter } from "@earendil-works/pi-coding-agent";

// Read the registered guides once during bundling. Starting a browser task
// does not need to import the agent SDK just to display a Skill description.
export function compileSkill(path) {
  const content = readFileSync(path, "utf8");
  const {
    frontmatter: { name, description },
  } = parseFrontmatter(content);
  if (
    typeof name !== "string" ||
    !/^[a-z0-9-]{1,64}$/.test(name) ||
    typeof description !== "string" ||
    !description.trim()
  )
    throw new Error(`Invalid bundled platform skill in ${path}`);
  return JSON.stringify({ name, description, content });
}

export const skillPlugin = {
  name: "postrove-skills",
  setup(build) {
    build.onLoad({ filter: /SKILL\.md$/ }, ({ path }) => ({
      loader: "json",
      contents: compileSkill(path),
    }));
  },
};
