import cloudflare from "@cloudflare/oxlint-config"
import { defineConfig } from "oxlint"
export default defineConfig({
  extends: [cloudflare],
  env: { browser: true, node: true },
  options: {
    typeAware: true,
    denyWarnings: true,
    reportUnusedDisableDirectives: "error",
    typeCheck: true,
  },
  ignorePatterns: [
    ".agent/**",
    ".agents/**",
    ".claude/**",
    ".codex/**",
    ".continue/**",
    ".cursor/**",
    ".gemini/**",
    ".opencode/**",
    ".pi/**",
    ".repos/**",
    ".roo/**",
    ".windsurf/**",
    "apps/lynvo/app/components/ui/**",
    "apps/lynvo/app/lib/cn-tables.ts",
    "apps/lynvo/app/routeTree.gen.ts",
    "**/.cloudflare/**",
    "**/dist/**",
    "**/build/**",
    "**/coverage/**",
    "**/.wrangler/**",
  ],
  jsPlugins: [
    { name: "lynvo", specifier: "./tools/oxlint/lynvo/index.ts" },
    {
      name: "shadcn",
      specifier: "@shadcn/lint",
    },
  ],
  plugins: [
    "typescript",
    "oxc",
    "unicorn",
    "import",
    "promise",
    "vitest",
    "react",
    "jsx-a11y",
  ],
  categories: {
    correctness: "warn",
    suspicious: "warn",
    perf: "warn",
  },
  overrides: [
    {
      files: ["apps/lynvo/tests/support/fake-d1.ts"],
      rules: { "typescript/no-unsafe-class-instance-assignment": "off" },
    },

    {
      files: ["apps/lynvo/app/**/*.{ts,tsx}"],
      rules: {
        "unicorn/prefer-dom-node-append": "off",
        "jsx-a11y/prefer-tag-over-role": "off",
        "jsx-a11y/no-noninteractive-tabindex": ["error", { roles: ["region"] }],

        "typescript/only-throw-error": [
          "error",
          { allow: ["Response", "Redirect", "NotFoundError"] },
        ],
      },
    },
    {
      files: ["apps/lynvo/sw.js"],
      globals: { __PRECACHE__: "readonly" },
    },
    {
      files: ["apps/lynvo/scripts/**"],
      rules: {
        "shadcn/no-unknown-classes": "off",
      },
    },
    {
      files: ["apps/lynvo/scripts/prerender.ts"],
      rules: {
        "typescript/no-unsafe-assignment": "off",
      },
    },
    {
      files: ["apps/lynvo-plugin-server/src/**"],
      rules: {
        "react-hooks/rules-of-hooks": "off",
        "react-hooks/exhaustive-deps": "off",
      },
    },
    {
      files: ["apps/lynvo/tests/**", "apps/lynvo/app/routes/**"],
      rules: {
        "no-restricted-imports": "off",
      },
    },
    {
      files: [
        "apps/lynvo/app/components/save-list/use-finder-browser-state.ts",
      ],
      rules: {
        "max-statements": "off",
      },
    },
    {
      files: ["apps/lynvo/app/lib/player-utils.ts"],
      rules: {
        "consistent-function-scoping": "off",
      },
    },
    {
      files: ["packages/plugin-server-protocol/src/runtime.ts"],
      rules: {},
    },
    {
      files: [
        "apps/lynvo/tests/**",
        "apps/lynvo-plugin-server/tests/**",
        "packages/plugin-server-protocol/tests/**",
        "packages/create-lynvo-plugin-server/tests/**",
      ],
      plugins: ["typescript", "vitest"],
      rules: {
        "consistent-function-scoping": "off",
        "max-params": "off",
        "max-statements": "off",
        "no-await-in-loop": "off",
        "vitest/no-focused-tests": "error",
        "vitest/no-disabled-tests": "error",
        "vitest/hoisted-apis-on-top": "error",
        "vitest/require-mock-type-parameters": "off",
        "vitest/require-to-throw-message": "off",
        "vitest/no-conditional-expect": "off",
        "vitest/valid-expect": "off",
        "react-hooks/rules-of-hooks": "off",
        "react-hooks/exhaustive-deps": "off",
        "vitest/expect-expect": "off",
      },
    },
  ],
  rules: {
    "lynvo/no-comments": "error",
    "lynvo/no-suppression-comments": "error",
    "no-restricted-imports": [
      "error",
      {
        patterns: [
          {
            regex: String.raw`^(?:~/|(?:\.\.?/)+.*)features/(links|auth)/[^/]+/.+$`,
            message: "Import feature internals through a feature entry point.",
          },
          {
            regex: String.raw`^(?:~/|(?:\.\.?/)+.*)features/site/[^/]+/[^/]+/.+$`,
            message: "Import feature internals through a feature entry point.",
          },
        ],
      },
    ],
    "shadcn/no-restyle": [
      "warn",
      {
        allow: ["layout"],
        contracts: [
          { pattern: "^AlertDialogAction$", allow: ["layout", "border-0"] },
          {
            pattern: "^(Tabs|TabsList)$",
            allow: ["layout", "gap-*"],
          },
          {
            pattern: "^Button$",
            allow: [
              "layout",
              "text-foreground",
              "rounded-none",
              "rounded-full",
            ],
          },
          {
            pattern: "^SelectTrigger$",
            allow: [
              "layout",
              "bg-transparent",
              "border-transparent",
              "rounded-xl",
              "text-foreground",
              "hover:bg-muted",
              "px-2.5",
              "py-1",
              "gap-1",
              "focus-visible:ring-0",
            ],
          },
        ],
      },
    ],
    "shadcn/no-raw-colors": "warn",
    "shadcn/no-arbitrary-values": [
      "warn",
      {
        allow: ["layout"],
      },
    ],
    "shadcn/no-inline-styles": "warn",
    "shadcn/require-static-classes": "warn",
    "shadcn/no-unknown-classes": [
      "warn",
      {
        allow: [
          "changelog-*",
          "docs-*",
          "home-*",
          "not-typeset",
          "player-*",
          "typeset",
          "typeset-*",
        ],
      },
    ],
    "react-hooks/rules-of-hooks": "error",
    "react-hooks/exhaustive-deps": "error",
    "react/react-in-jsx-scope": "off",
    "react/exhaustive-effect-dependencies": "warn",
    "react/set-state-in-effect": "warn",
    "react/memo-dependencies": "warn",
    "react/purity": "warn",
    "react/refs": "warn",
    "react/no-array-index-key": "warn",
    "react/use-memo": "warn",
    "react/globals": "warn",
    "react/jsx-no-useless-fragment": "warn",
    "react/no-react-children": "warn",
    "react/hook-use-state": "warn",
    "react/no-unescaped-entities": "warn",
    "unicorn/prefer-string-replace-all": "warn",
    "typescript/no-explicit-any": "error",
    "import/no-cycle": "error",
    "import/no-unassigned-import": "off",
    "typescript/no-unsafe-type-assertion": "off",
    "no-promise-executor-return": "error",
    eqeqeq: "warn",
    "no-var": "warn",
    "prefer-const": "warn",
    curly: "warn",
    "no-eval": "warn",
    "no-implied-eval": "warn",
    "max-statements": [
      "warn",
      {
        max: 20,
      },
    ],
    "max-params": "warn",
    "no-nested-ternary": "warn",
    "no-extra-boolean-cast": "warn",
    "no-await-in-loop": "warn",
    "prefer-destructuring": "warn",
    "no-duplicate-imports": ["warn", { allowSeparateTypeImports: true }],
    "no-useless-catch": "warn",
    "consistent-type-imports": "warn",
    "no-underscore-dangle": [
      "warn",
      {
        allow: [
          "_tag",
          "__APP_VERSION__",
          "__BUILD_TIME__",
          "__TSR_key",
          "_notFound",
          "_splat",
        ],
      },
    ],
    "@typescript-eslint/no-unused-vars": [
      "warn",
      {
        argsIgnorePattern: "^_",
        varsIgnorePattern: "^_",
        caughtErrorsIgnorePattern: "^_",
      },
    ],
  },
  settings: {
    shadcn: {
      ui: "~/components/ui",
    },
  },
})
