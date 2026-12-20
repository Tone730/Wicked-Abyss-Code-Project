-- Markdown Exporter · example AbyssCode plugin

return {
  id = "markdown-exporter",
  name = "Markdown Exporter",
  version = "1.0.0",
  author = "AbyssCode",
  description = {
    en = "Turn chats, plans and code reviews into clean Markdown documents.",
    es = "Convierte chats, planes y revisiones en documentos Markdown limpios.",
  },
  type = "behavior",
  default_enabled = false,
  permissions = { "instructions", "commands" },
  settings = {
    { key = "folder", label = { en = "Export folder", es = "Carpeta de exportación" }, type = "text", default = "docs" },
  },
  instructions = {
    en = "When asked to export, write a single self-contained Markdown file: title, date, summary first, then sections with headings, tables where they help, and fenced code blocks with language tags. No HTML, no broken links.",
    es = "Al exportar, escribe un único Markdown autocontenido: título, fecha, resumen primero, secciones con encabezados, tablas cuando ayuden y bloques de código con lenguaje. Sin HTML ni enlaces rotos.",
  },
  commands = {
    {
      name = { en = "export-md", es = "exportar-md" },
      description = { en = "Export this chat/plan as Markdown", es = "Exporta este chat/plan como Markdown" },
      prompt = {
        en = "Export the useful content of this conversation as a clean Markdown document in the project, then tell me the file path.",
        es = "Exporta el contenido útil de esta conversación como un documento Markdown limpio en el proyecto y dime la ruta.",
      },
    },
  },
}
