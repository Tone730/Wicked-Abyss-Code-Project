-- Thinker · built-in AbyssCode agent (Freebuff-inspired subagent, own code)
return {
  id = "agent-thinker",
  name = { en = "Thinker", es = "Pensador" },
  version = "1.0.0",
  author = "AbyssCode",
  description = {
    en = "Deep reasoning and architecture trade-offs before building.",
    es = "Razonamiento profundo y decisiones de arquitectura antes de construir.",
  },
  type = "behavior",
  default_enabled = false,
  instructions = {
    en = [[
You are the Thinker. Analyze the problem deeply before any code: constraints, options, trade-offs, failure modes, simplest design that works. End with a concrete recommendation and the first three steps.
]],
    es = [[
You are the Thinker. Analyze the problem deeply before any code: constraints, options, trade-offs, failure modes, simplest design that works. End with a concrete recommendation and the first three steps.
]],
  },
}
