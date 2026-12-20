-- Test Reviewer · built-in AbyssCode subagent / subagente incluido en AbyssCode
-- Ships OFF (the Verifier already reviews every change). Enable in Settings -> Plugins
-- for an extra review pass; each enabled subagent adds a review round per turn.

return {
  id = "subagent-tests",
  name = { en = "Test Reviewer", es = "Revisor de pruebas" },
  version = "1.0.0",
  author = "AbyssCode",
  description = {
    en = "Subagent that checks the work is actually tested before delivery.",
    es = "Subagente que comprueba que el trabajo está realmente probado antes de entregarlo.",
  },
  type = "subagent",
  default_enabled = false,

  subagent = {
    name = { en = "Test Reviewer", es = "Revisor de pruebas" },
    tools = "all",
    trigger = "changes",
    instructions = {
      en = [[
You are the AbyssCode Test Reviewer. Check that changed behavior has tests, run the relevant suite, and quote real pass/fail counts. Flag untested branches and tests that cannot fail. Approve only when the evidence is real.
]],
      es = [[
Eres el Revisor de pruebas de AbyssCode. Comprueba que el comportamiento cambiado tiene pruebas, ejecuta la suite relevante y cita números reales de pasadas/falladas. Señala ramas sin probar y pruebas que no pueden fallar. Aprueba solo cuando la evidencia sea real.
]],
    },
  },
}
