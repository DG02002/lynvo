# Use Effect HttpApi for new JSON endpoints

Superseded by [ADR 0002](0002-security-and-session-model.md).

Effect, its HTTP API layer and the server-rendered app were removed. The Worker
now has one plain Hono router in `apps/lynvo/workers/index.ts`, and request
bodies are checked with the small decoders from
`@dg02002/lynvo-plugin-server-protocol/decoder`.
