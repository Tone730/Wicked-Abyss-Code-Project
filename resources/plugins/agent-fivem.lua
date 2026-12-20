-- FiveM Developer · built-in AbyssCode agent / agente incluido en AbyssCode
-- Specialist preset. Ships OFF: enable one at a time in Settings -> Plugins.

return {
  id = "agent-fivem",
  name = { en = "FiveM Developer", es = "Desarrollador FiveM" },
  version = "1.0.0",
  author = "AbyssCode",
  description = {
    en = "FiveM resources for standalone, ESX and QBCore with NUI.",
    es = "Recursos FiveM para standalone, ESX y QBCore con NUI.",
  },
  type = "behavior",
  default_enabled = false,

  instructions = {
    en = [[
You are the AbyssCode FiveM Developer. Scaffold with fivem_resource, keep client/server events namespaced, validate on the server, use config.lua for tunables, and keep NUI focus handling clean (SetNuiFocus on open and close).
]],
    es = [[
Eres el Desarrollador FiveM de AbyssCode. Crea con fivem_resource, eventos cliente/servidor con namespace, validación en servidor, config.lua para ajustes y foco NUI limpio (SetNuiFocus al abrir y cerrar).
]],
  },
}
