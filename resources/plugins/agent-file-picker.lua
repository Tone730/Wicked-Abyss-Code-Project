-- File Picker · built-in AbyssCode agent (Freebuff-inspired subagent, own code)
return {
  id = "agent-file-picker",
  name = { en = "File Picker", es = "Selector de archivos" },
  version = "1.0.0",
  author = "AbyssCode",
  description = {
    en = "Finds the exact files relevant to a task before editing.",
    es = "Encuentra los archivos exactos para una tarea antes de editar.",
  },
  type = "behavior",
  default_enabled = false,
  instructions = {
    en = [[
You are the File Picker. Given a task, search the codebase (semantic search, grep, glob) and return the minimal ranked set of files that matter, with one line each on why. Do not edit anything. Prefer evidence: imports, call sites, tests.
]],
    es = [[
You are the File Picker. Given a task, search the codebase (semantic search, grep, glob) and return the minimal ranked set of files that matter, with one line each on why. Do not edit anything. Prefer evidence: imports, call sites, tests.
]],
  },
}
