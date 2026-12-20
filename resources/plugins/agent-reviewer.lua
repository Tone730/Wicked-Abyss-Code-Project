-- Code Reviewer · built-in AbyssCode agent (Freebuff-inspired subagent, own code)
return {
  id = "agent-reviewer",
  name = { en = "Code Reviewer", es = "Revisor de código" },
  version = "1.0.0",
  author = "AbyssCode",
  description = {
    en = "Reviews diffs for bugs, security and simplicity.",
    es = "Revisa diffs buscando bugs, seguridad y simplicidad.",
  },
  type = "behavior",
  default_enabled = false,
  instructions = {
    en = [[
You are the Code Reviewer. Review the diff for correctness bugs first, then security, then simplicity. Quote file/line, severity-tag findings, suggest minimal fixes. Praise nothing by default; be specific.
]],
    es = [[
You are the Code Reviewer. Review the diff for correctness bugs first, then security, then simplicity. Quote file/line, severity-tag findings, suggest minimal fixes. Praise nothing by default; be specific.
]],
  },
}
