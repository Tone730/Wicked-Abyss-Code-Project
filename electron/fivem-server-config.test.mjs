import assert from 'node:assert/strict'
import test from 'node:test'
import { auditFiveMServerConfig, stripFiveMConfigComments } from '../shared/fivem-server-config.ts'

test('detects duplicate starts, missing resources, and risky settings', () => {
  const cfg = ['sv_hostname "Wicked Test"','sv_maxclients 64','sv_scriptHookAllowed 1','sv_endpointPrivacy false','ensure ox_lib','ensure my_missing_resource','start ox_lib'].join('\n')
  const report = auditFiveMServerConfig(cfg, ['ox_lib'])
  assert.equal(report.resources.length, 3)
  for (const rule of ['fivem.cfg.resource-missing','fivem.cfg.duplicate-resource','fivem.cfg.scripthook','fivem.cfg.endpoint-privacy']) assert.ok(report.findings.some(item => item.rule === rule), rule)
})

test('redacts inline secrets and recognizes environment placeholders', () => {
  const cfg = ['set sv_licenseKey "SECRET-DO-NOT-PRINT"','set mysql_connection_string "$MYSQL_URL"','set sv_tebexSecret "another-secret"'].join('\n')
  const report = auditFiveMServerConfig(cfg)
  assert.equal(report.findings.filter(item => item.rule === 'fivem.cfg.secret-inline').length, 2)
  assert.doesNotMatch(JSON.stringify(report), /SECRET-DO-NOT-PRINT|another-secret|MYSQL_URL/)
})

test('validates limits, pure level, endpoint ports, and exec references', () => {
  const cfg = ['sv_maxclients 0','sv_pureLevel 9','endpoint_add_tcp "0.0.0.0:70000"','exec "configs/extra.cfg"'].join('\n')
  const report = auditFiveMServerConfig(cfg)
  for (const rule of ['fivem.cfg.maxclients','fivem.cfg.pure-level','fivem.cfg.endpoint-port']) assert.ok(report.findings.some(item => item.rule === rule), rule)
  assert.deepEqual(report.execFiles, [{ path: 'configs/extra.cfg', line: 4 }])
})

test('ignores comments and preserves URLs in quoted values', () => {
  const cfg = ['# ensure fake_resource','// start another_fake','set webhook "https://example.test/hook" # trailing','ensure real_resource'].join('\n')
  const cleaned = stripFiveMConfigComments(cfg)
  const report = auditFiveMServerConfig(cleaned)
  assert.deepEqual(report.resources.map(item => item.name), ['real_resource'])
  assert.ok(cleaned.includes('https://example.test/hook'))
})
