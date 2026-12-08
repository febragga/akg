export function imageDimensions(bytes: Uint8Array): readonly [number, number] | null {
  const header = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length >= 24 && header.getUint32(0) === 0x89504e47 && header.getUint32(12) === 0x49484452) {
    return [header.getUint32(16), header.getUint32(20)];
  }
  if (bytes.length >= 10 && header.getUint32(0) === 0x47494638) {
    return [header.getUint16(6, true), header.getUint16(8, true)];
  }
  if (bytes.length >= 30 && header.getUint32(0) === 0x52494646 && header.getUint32(8) === 0x57454250) {
    const chunk = header.getUint32(12);
    if (chunk === 0x56503858) return [1 + (header.getUint32(24, true) & 0xffffff), 1 + (header.getUint32(26, true) >>> 8)];
    if (chunk === 0x5650384c) {
      const size = header.getUint32(21, true);
      return [1 + (size & 0x3fff), 1 + ((size >> 14) & 0x3fff)];
    }
    if (chunk === 0x56503820) return [header.getUint16(26, true) & 0x3fff, header.getUint16(28, true) & 0x3fff];
  }
  if (bytes.length >= 26 && header.getUint16(0) === 0x424d) {
    const dibSize = header.getUint32(14, true);
    if (dibSize === 12) return [header.getUint16(18, true), header.getUint16(20, true)];
    if (dibSize >= 40) return [Math.abs(header.getInt32(18, true)), Math.abs(header.getInt32(22, true))];
  }
  if (bytes.length > 4 && header.getUint16(0) === 0xffd8) {
    for (let offset = 2; offset + 4 <= bytes.length && bytes[offset] === 0xff;) {
      const marker = bytes[offset + 1];
      const length = header.getUint16(offset + 2);
      if (length < 2 || offset + 2 + length > bytes.length || marker === 0xda) break;
      if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(marker) && length >= 7) {
        return [header.getUint16(offset + 7), header.getUint16(offset + 5)];
      }
      offset += 2 + length;
    }
  }
  return null;
}
