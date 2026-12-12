/** Convert one grayscale video frame (8-bit luminance) into fixed-width text art. */
export function videoFrameToAscii(
  pixels: Uint8Array,
  width: number,
  height: number,
  ramp = '@%#*+=-:. ',
): string {
  if (!Number.isInteger(width) || width < 1 || !Number.isInteger(height) || height < 1) {
    throw new Error('Frame dimensions must be positive integers.')
  }
  if (pixels.length !== width * height) throw new Error('Frame byte count does not match its dimensions.')
  if (ramp.length < 2 || ramp.length > 128) throw new Error('ASCII ramp must contain between 2 and 128 characters.')
  const last = ramp.length - 1
  const lines: string[] = []
  for (let y = 0; y < height; y++) {
    let line = ''
    for (let x = 0; x < width; x++) {
      const luminance = pixels[y * width + x] ?? 0
      line += ramp[Math.round((luminance / 255) * last)] ?? ' '
    }
    lines.push(line)
  }
  return lines.join('\n')
}
