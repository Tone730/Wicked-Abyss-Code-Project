export interface NetworkEvidencePacket {
  time: string
  source: string
  destination: string
  protocol: string
  sourcePort: string
  destinationPort: string
  length: string
  dnsQueryName?: string
  dnsAnswerIp?: string
}

export interface NetworkEvidenceEvent {
  time: string
  source: string
  destination: string
  protocol: string
  sourcePort: string
  destinationPort: string
  bytes: number
  dnsDomain?: string
  dnsAnswerIp?: string
  summary: string
}

/**
 * Build a bounded, chronological metadata-only evidence view.
 * DNS annotations are included only when the analyst explicitly opted in.
 */
export function buildNetworkEvidenceTimeline(
  packets: NetworkEvidencePacket[],
  dnsEnabled: boolean,
  limit = 30,
): NetworkEvidenceEvent[] {
  const domainsByAddress = new Map<string, Set<string>>()
  if (dnsEnabled) {
    for (const packet of packets) {
      const domain = packet.dnsQueryName?.trim()
      const address = packet.dnsAnswerIp?.trim()
      if (!domain || !address) continue
      const domains = domainsByAddress.get(address) ?? new Set<string>()
      domains.add(domain)
      domainsByAddress.set(address, domains)
    }
  }

  // Keep this exported helper bounded even when callers pass NaN, Infinity,
  // fractions, or an unexpectedly large limit.
  const safeLimit = Number.isFinite(limit) ? Math.max(0, Math.min(500, Math.floor(limit))) : 30

  const ordered = packets.map((packet, index) => ({ packet, index }))
    .sort((left, right) => {
      const leftTime = Date.parse(left.packet.time)
      const rightTime = Date.parse(right.packet.time)
      if (Number.isFinite(leftTime) && Number.isFinite(rightTime) && leftTime !== rightTime) return leftTime - rightTime
      return left.packet.time.localeCompare(right.packet.time) || left.index - right.index
    })
  const selected = safeLimit === 0 ? [] : ordered.slice(-safeLimit)

  return selected.map(({ packet }) => {
    const matchedAddress = [packet.destination, packet.source]
      .find(address => domainsByAddress.has(address))
    const domains = matchedAddress ? Array.from(domainsByAddress.get(matchedAddress) ?? []) : []
    const protocol = packet.protocol || 'Unknown'
    return {
      time: packet.time,
      source: packet.source,
      destination: packet.destination,
      protocol,
      sourcePort: packet.sourcePort,
      destinationPort: packet.destinationPort,
      bytes: Number(packet.length) || 0,
      ...(domains.length ? { dnsDomain: domains.join(', '), dnsAnswerIp: matchedAddress } : {}),
      summary: domains.length
        ? protocol + ' traffic involving DNS-resolved address ' + matchedAddress + ' (' + domains.join(', ') + ')'
        : protocol + ' packet metadata observed',
    }
  })
}
