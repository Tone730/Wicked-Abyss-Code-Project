import test from 'node:test'
import assert from 'node:assert/strict'
import { captureExitMessage, isValidCaptureInterfaceId, parseCaptureOutput, parseInterfaces, parsePacketLine } from './netcapture.ts'

test('parseInterfaces reads numbered TShark interfaces with CRLF and LF', () => {
  assert.deepEqual(parseInterfaces('1. Ethernet 2\r\n2. Wi-Fi\n1234567. Unsupported long ID\n'), [
    { id: '1', name: 'Ethernet 2' },
    { id: '2', name: 'Wi-Fi' },
  ])
})

test('parsePacketLine reads IPv4 fields and optional DNS metadata', () => {
  const row = [
    'Dec 12, 2026 12:00:00.000000000',
    '192.0.2.10', '', '198.51.100.20', '',
    '53000', '', '443', '', 'TLS', '512',
    'portal.example.test', '203.0.113.8', '',
  ].join('\t')
  assert.deepEqual(parsePacketLine(row, true), {
    time: 'Dec 12, 2026 12:00:00.000000000',
    source: '192.0.2.10',
    destination: '198.51.100.20',
    sourcePort: '53000',
    destinationPort: '443',
    protocol: 'TLS',
    length: '512',
    dnsQueryName: 'portal.example.test',
    dnsAnswerIp: '203.0.113.8',
  })
  const withoutDns = parsePacketLine(row, false)
  assert.equal(withoutDns?.dnsQueryName, undefined)
  assert.equal(withoutDns?.dnsAnswerIp, undefined)
})

test('parsePacketLine falls back to IPv6 and UDP fields', () => {
  const row = [
    'time', '', '2001:db8::1', '', '2001:db8::2',
    '', '5353', '', '53', 'DNS', '88',
  ].join('\t')
  const packet = parsePacketLine(row, false)
  assert.equal(packet?.source, '2001:db8::1')
  assert.equal(packet?.destination, '2001:db8::2')
  assert.equal(packet?.sourcePort, '5353')
  assert.equal(packet?.destinationPort, '53')
})

test('parsePacketLine rejects malformed and oversized rows and sanitizes length', () => {
  assert.equal(parsePacketLine('', false), null)
  assert.equal(parsePacketLine('too\tfew\tfields', false), null)
  const row = ['time', '192.0.2.1', '', '198.51.100.1', '', '1', '', '2', '', 'TCP', 'not-a-number'].join('\t')
  assert.equal(parsePacketLine(row, false)?.length, '')
  assert.equal(parsePacketLine('x'.repeat(16_385), false), null)
})

test('parseCaptureOutput splits LF and CRLF records without dropping packets', () => {
  const first = ['t1', '192.0.2.1', '', '198.51.100.1', '', '10', '', '443', '', 'TCP', '60'].join('\t')
  const second = ['t2', '', '2001:db8::1', '', '2001:db8::2', '', '53', '', '5353', 'UDP', '72'].join('\t')
  assert.deepEqual(parseCaptureOutput(first + '\r\n' + second + '\n', false), [
    {
      time: 't1', source: '192.0.2.1', destination: '198.51.100.1',
      sourcePort: '10', destinationPort: '443', protocol: 'TCP', length: '60',
    },
    {
      time: 't2', source: '2001:db8::1', destination: '2001:db8::2',
      sourcePort: '53', destinationPort: '5353', protocol: 'UDP', length: '72',
    },
  ])
})

test('parseCaptureOutput accepts a final packet without a trailing newline', () => {
  const row = ['final', '192.0.2.1', '', '198.51.100.1', '', '10', '', '443', '', 'TCP', '60'].join('\t')
  assert.equal(parseCaptureOutput(row, false).length, 1)
  assert.equal(parseCaptureOutput(row, false)[0]?.time, 'final')
})

test('parseCaptureOutput ignores empty and malformed lines', () => {
  const row = ['t1', '192.0.2.1', '', '198.51.100.1', '', '10', '', '443', '', 'TCP', '60'].join('\t')
  assert.equal(parseCaptureOutput('\r\n' + row + '\ninvalid\n', false).length, 1)
})

test('parsePacketLine reads the first IPv6 DNS answer when present', () => {
  const row = [
    'time', '192.0.2.1', '', '198.51.100.2', '',
    '53000', '', '53', '', 'DNS', '96',
    'host.example.test', '', '2001:db8::53',
  ].join('\t')
  const packet = parsePacketLine(row, true)
  assert.equal(packet?.dnsQueryName, 'host.example.test')
  assert.equal(packet?.dnsAnswerIp, '2001:db8::53')
})

test('capture interface IDs are bounded numeric identifiers', () => {
  assert.equal(isValidCaptureInterfaceId('1'), true)
  assert.equal(isValidCaptureInterfaceId('123456'), true)
  assert.equal(isValidCaptureInterfaceId(''), false)
  assert.equal(isValidCaptureInterfaceId('1;quit'), false)
  assert.equal(isValidCaptureInterfaceId('-1'), false)
  assert.equal(isValidCaptureInterfaceId('1234567'), false)
})

test('capture exit messages explain common Windows capture permission failures', () => {
  assert.match(captureExitMessage(2, 'You do not have permission to capture on that device', false), /Npcap.*permission/i)
  assert.match(captureExitMessage(2, 'The NPF driver is not running', false), /Npcap.*permission/i)
  assert.match(captureExitMessage(2, "The NPF driver isn't running", false), /Npcap.*permission/i)
  assert.equal(captureExitMessage(0, '', false), 'Capture stopped.')
  assert.equal(captureExitMessage(1, 'unexpected TShark failure', false), 'unexpected TShark failure')
  assert.equal(captureExitMessage(1, 'permission denied', true), 'Capture stopped.')
})
