-- Gitmoji Commits · example AbyssCode plugin

return {
  id = "gitmoji-commits",
  name = "Gitmoji Commit Helper",
  version = "1.0.0",
  author = "AbyssCode",
  description = {
    en = "Conventional commits with gitmoji prefixes, generated from the diff.",
    es = "Commits convencionales con prefijo gitmoji, generados desde el diff.",
  },
  type = "behavior",
  default_enabled = false,
  permissions = { "instructions", "commands" },
  instructions = {
    en = "Commit messages: '<emoji> <type>: <imperative summary>' under 72 chars, body explains why. Emojis: ✨ feat, 🐛 fix, ♻️ refactor, 📝 docs, 🎨 style, ⚡ perf, ✅ test, 🔧 chore, 🚀 deploy, 🔒 security. One logical change per commit; never commit secrets.",
    es = "Mensajes de commit: '<emoji> <tipo>: <resumen imperativo>' en menos de 72 caracteres, el cuerpo explica el porqué. Emojis: ✨ feat, 🐛 fix, ♻️ refactor, 📝 docs, 🎨 style, ⚡ perf, ✅ test, 🔧 chore, 🚀 deploy, 🔒 security. Un cambio lógico por commit; nunca subas secretos.",
  },
  commands = {
    {
      name = { en = "commit-msg", es = "mensaje-commit" },
      description = { en = "Write a gitmoji commit message for the current diff", es = "Escribe el mensaje gitmoji para el diff actual" },
      prompt = {
        en = "Look at the current git diff and write the gitmoji commit message for it. Show the message first; only commit if I say so.",
        es = "Mira el diff actual de git y escribe el mensaje de commit gitmoji. Muéstralo primero; solo haz commit si te lo digo.",
      },
    },
  },
}
