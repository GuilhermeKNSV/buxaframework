// Tests run on this checkout only: helper agents' worktrees under .claude/ hold their own (older) copies.
import { defineConfig, configDefaults } from "vitest/config";

export default defineConfig({
  test: { exclude: [...configDefaults.exclude, ".claude/**"] }
});
