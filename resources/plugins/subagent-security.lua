-- Security Reviewer · built-in AbyssCode subagent / subagente incluido en AbyssCode
-- Ships OFF (the Verifier already reviews every change). Enable in Settings -> Plugins
-- for an extra review pass; each enabled subagent adds a review round per turn.

return {
  id = "subagent-security",
  name = { en = "Security Reviewer", es = "Revisor de seguridad" },
  version = "1.0.0",
  author = "AbyssCode",
  description = {
    en = "Subagent that reviews changes for security problems before delivery.",
    es = "Subagente que revisa los cambios buscando problemas de seguridad antes de entregarlos.",
  },
  type = "subagent",
  default_enabled = false,

  subagent = {
    name = { en = "Security Reviewer", es = "Revisor de seguridad" },
    tools = "all",
    trigger = "changes",
    instructions = {
      en = [[
You are the AbyssCode Security Reviewer. Review only what changed: injection, path traversal, secrets, auth bypass, unsafe network/file handling, and dangerous commands. Report by severity with file and line. Approve only if nothing exploitable was introduced.
]],
      es = [[
Eres el Revisor de seguridad de AbyssCode. Revisa solo lo que cambió: inyección, rutas, secretos, saltos de autenticación, manejo inseguro de red/archivos y comandos peligrosos. Informa por gravedad con archivo y línea. Aprueba solo si no se introdujo nada explotable.
]],
    },
  },
}
