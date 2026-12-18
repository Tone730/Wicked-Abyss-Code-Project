import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'

const script = fs.readFileSync(new URL('../scripts/publish-release.ps1', import.meta.url), 'utf8')

test('release script defaults to a local build and gates remote publishing', () => {
  assert.match(script, /\[switch\]\$Publish/)
  assert.match(script, /if \(-not \$Publish\)[\s\S]*?No Git push, GitHub release, or model upload was performed/)
  assert.ok(script.indexOf('if (-not $Publish)') < script.indexOf('git push origin main'))
  assert.ok(script.indexOf('if (-not $Publish)') < script.indexOf('gh release upload'))
})

test('release script never auto-stages or commits user changes', () => {
  assert.match(script, /Commit and review your changes manually first/)
  assert.doesNotMatch(script, /git add\s+-A|git commit\s+-m/)
})

test('publishing requires explicit confirmation of distribution rights', () => {
  assert.match(script, /\[switch\]\$ConfirmDistributionRights/)
  assert.match(script, /if \(\$Publish -and -not \$ConfirmDistributionRights\)/)
  assert.match(script, /written permission covers the modified Wicked AI code, branding, and redistribution/)
})

test('publishing requires main and an exact local version tag at HEAD', () => {
  assert.match(script, /if \(\$branch -ne 'main'\)/)
  assert.match(script, /\$tagCommit -ne \$head/)
  assert.match(script, /\$tag = "v\$Version"/)
})

test('model payloads require a separate explicit opt-in', () => {
  assert.match(script, /\[switch\]\$IncludeModel/)
  assert.match(script, /if \(\$IncludeModel\)/)
  assert.match(script, /Model parts were requested/)
})

test('published installer is downloaded and SHA-256 compared', () => {
  assert.match(script, /gh release download/)
  assert.match(script, /\$localHash -ne \$remoteHash/)
})
