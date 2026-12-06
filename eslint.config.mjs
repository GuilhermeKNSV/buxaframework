import js from "@eslint/js";
import globals from "globals";

const foundryGlobals = { game: "readonly", foundry: "readonly", CONFIG: "readonly", Hooks: "readonly", canvas: "readonly", ui: "readonly" };

export default [
  { ignores: ["node_modules/", "design/", "dist/", ".claude/"] },
  js.configs.recommended,
  {
    rules: {
      "no-unused-vars": ["error", { varsIgnorePattern: "^_", argsIgnorePattern: "^_", destructuredArrayIgnorePattern: "^_" }]
    }
  },
  {
    files: ["src/**/*.mjs"],
    languageOptions: { ecmaVersion: 2024, sourceType: "module", globals: { ...globals.browser, ...foundryGlobals } }
  },
  {
    files: ["tools/**/*.mjs", "tests/**/*.mjs", "*.mjs"],
    languageOptions: { ecmaVersion: 2024, sourceType: "module", globals: { ...globals.node, ...globals.browser } }
  }
];
