import test from 'node:test'
import assert from 'node:assert/strict'
import { buildNetworkEvidenceTimeline } from './networkEvidence.ts'

const packet = (overrides = {}) => ({
  time: '2026-12-12T10:00:00.000Z',
  source: '10.0.0.5',
  destination: '198.51.100.20',
  protocol: 'TCP',
  sourcePort: '50000',
  destinationPort: '443',
  length: '128',
  ...overrides,
})

test('orders evidence chronologically and annotates DNS-resolved endpoints when opted in', () => {
  const events = buildNetworkEvidenceTimeline([
    packet({ time: '2026-12-12T10:00:02.000Z' }),
    packet({ time: '2026-12-12T10:00:01.000Z', dnsQueryName: 'updates.example.test', dnsAnswerIp: '198.51.100.20', protocol: 'DNS' }),
  ], true)
  assert.equal(events[0]?.time, '2026-12-12T10:00:01.000Z')
  assert.equal(events[1]?.dnsDomain, 'updates.example.test')
  assert.equal(events[1]?.dnsAnswerIp, '198.51.100.20')
  assert.match(events[1]?.summary ?? '', /DNS-resolved address/)
})

test('does not expose DNS names or answers when DNS collection is disabled', () => {
  const events = buildNetworkEvidenceTimeline([
    packet({ dnsQueryName: 'private.example.test', dnsAnswerIp: '198.51.100.20' }),
  ], false)
  assert.equal(events[0]?.dnsDomain, undefined)
  assert.equal(events[0]?.dnsAnswerIp, undefined)
  assert.doesNotMatch(events[0]?.summary ?? '', /private\.example\.test/)
})

test('keeps only the requested number of most recent events', () => {
  const events = buildNetworkEvidenceTimeline([
    packet({ time: '2026-12-12T10:00:01.000Z' }),
    packet({ time: '2026-12-12T10:00:03.000Z' }),
    packet({ time: '2026-12-12T10:00:02.000Z' }),
  ], false, 2)
  assert.deepEqual(events.map(event => event.time), [
    '2026-12-12T10:00:02.000Z',
    '2026-12-12T10:00:03.000Z',
  ])
})

test('normalizes unsafe timeline limits and never returns more than 500 events', () => {
  const packets = Array.from({ length: 520 }, (_, index) => packet({
    time: new Date(Date.UTC(2026, 11, 12, 10, 0, index)).toISOString(),
  }))
  assert.equal(buildNetworkEvidenceTimeline(packets, false, Number.NaN).length, 30)
  assert.equal(buildNetworkEvidenceTimeline(packets, false, Number.POSITIVE_INFINITY).length, 30)
  assert.equal(buildNetworkEvidenceTimeline(packets, false, -5).length, 0)
  assert.equal(buildNetworkEvidenceTimeline(packets, false, 2.9).length, 2)
  assert.equal(buildNetworkEvidenceTimeline(packets, false, 900).length, 500)
})
