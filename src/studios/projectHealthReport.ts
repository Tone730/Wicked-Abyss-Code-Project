import { formatProjectInventory, type ProjectInventory } from '../../shared/project-inventory'

export interface ProjectHealthReportInput {
  projectName: string
  files: number
  directories: number
  totalBytes: number
  truncated: boolean
  packageJsonStatus: string
  unreadable: number
  skippedLinks: number
  largeFiles: Array<{ path: string; size: number }>
  ignoredFolders: string[]
  inventory: ProjectInventory
}

function oneLine(value: string): string {
  return value.replace(/[\\r\\n\\t]+/g, ' ').trim()
}

/** Build a shareable, read-only report without including the absolute workspace path. */
export function createProjectHealthReport(input: ProjectHealthReportInput, generatedAt = new Date().toISOString()): string {
  const lines = [
    '# Wicked AI — Project Health Report',
    '',
    '- Project: ' + oneLine(input.projectName),
    '- Generated: ' + oneLine(generatedAt),
    '- Scan result: ' + input.files + ' files, ' + input.directories + ' folders, ' + (input.totalBytes / 1024 / 1024).toFixed(1) + ' MB',
    '- Scan complete: ' + (input.truncated ? 'no — the 5,000-entry scan limit was reached' : 'yes'),
    '- package.json metadata: ' + oneLine(input.packageJsonStatus),
    '- Unreadable entries: ' + input.unreadable,
    '- Skipped symbolic links: ' + input.skippedLinks,
    '',
    '## Scan scope',
    '',
    '- This is a bounded, read-only structural scan; it does not execute project code.',
    '- Dependency and build-output folders are excluded from the inventory.',
    '- The report contains relative paths only; the absolute workspace path is intentionally omitted.',
    '- Large files are listed as metadata only; their contents are not copied.',
    '',
    '## Large files (over 1 MB)',
    '',
    ...(input.largeFiles.length ? input.largeFiles.map(file => '- ' + oneLine(file.path) + ' — ' + (file.size / 1024 / 1024).toFixed(1) + ' MB') : ['- None detected.']),
    '',
    '## Excluded folders',
    '',
    ...(input.ignoredFolders.length ? input.ignoredFolders.map(folder => '- ' + oneLine(folder)) : ['- No excluded folder names reported.']),
    '',
    formatProjectInventory(input.inventory),
  ]
  return lines.join('\\n')
}
