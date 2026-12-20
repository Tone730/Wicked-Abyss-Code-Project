-- Pomodoro · example AbyssCode plugin (behavior + commands + settings)

return {
  id = "pomodoro",
  name = "Pomodoro Focus",
  version = "1.0.0",
  author = "AbyssCode",
  description = {
    en = "Focus sessions: break work into timed sprints with clear stop points.",
    es = "Sesiones de enfoque: divide el trabajo en sprints con pausas claras.",
  },
  type = "behavior",
  default_enabled = false,
  permissions = { "instructions", "commands" },
  settings = {
    { key = "minutes", label = { en = "Sprint minutes", es = "Minutos por sprint" }, type = "number", default = "25" },
  },
  instructions = {
    en = "Work in focused sprints. Start each sprint by stating the single goal and the stop point. Keep changes small enough to finish inside one sprint; when the sprint goal is met, summarize what changed and suggest a break before the next sprint.",
    es = "Trabaja en sprints enfocados. Empieza cada sprint diciendo el único objetivo y el punto de parada. Mantén los cambios pequeños para terminar dentro del sprint; al cumplir el objetivo, resume lo cambiado y sugiere una pausa.",
  },
  commands = {
    {
      name = { en = "focus", es = "enfoque" },
      description = { en = "Start a focus sprint on a task", es = "Empieza un sprint de enfoque" },
      prompt = {
        en = "Start a focus sprint: ask me for the one task if I did not name it, state the goal and stop point, then work only on that until it is done.",
        es = "Empieza un sprint de enfoque: pregúntame la única tarea si no la dije, declara objetivo y punto de parada, y trabaja solo en eso hasta terminar.",
      },
    },
  },
}
