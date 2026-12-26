const ROOTS =
  "(?:packages/plugin-server-protocol/src|apps/lynvo-plugin-server/src|apps/lynvo/workers)"
const INTERNALS = `^${ROOTS}/[^/]+/[^/]+/`
module.exports = {
  forbidden: [
    {
      name: "entrypoint-boundary-from-app",
      severity: "error",
      from: { pathNot: `^${ROOTS}/` },
      to: { path: INTERNALS },
    },
    {
      name: "entrypoint-boundary-across-modules",
      severity: "error",
      from: { path: `^(${ROOTS})/([^/]+)/`, pathNot: `^${ROOTS}/[^/]+/tests/` },
      to: { path: INTERNALS, pathNot: "^$1/$2/" },
    },
    {
      name: "tests-through-entrypoints",
      severity: "error",
      from: { path: `^(${ROOTS})/([^/]+)/tests/` },
      to: { path: INTERNALS, pathNot: "^$1/$2/tests/" },
    },
    {
      name: "no-worker-imports-in-spa",
      severity: "error",
      from: { path: "^apps/lynvo/app/" },
      to: { path: "^apps/lynvo/workers/" },
    },
    {
      name: "no-circular",
      severity: "error",
      from: {},
      to: { circular: true, viaOnly: { dependencyTypesNot: ["type-only"] } },
    },
  ],
  options: {
    tsConfig: {
      fileName: process.env.BOUNDARY_TSCONFIG || "apps/lynvo/tsconfig.json",
    },
    doNotFollow: { path: "node_modules" },
    tsPreCompilationDeps: true,
    combinedDependencies: true,
    enhancedResolveOptions: {
      extensions: [".ts", ".tsx", ".js", ".jsx", ".json"],
    },
  },
}
