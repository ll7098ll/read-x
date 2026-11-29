import {crc32, inflateSync} from 'node:zlib';

const SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const MAX_PNG_BYTES = 128 * 1024;
export const MAX_EXAM_ARTWORK_BYTES = 256 * 1024;

// Use a small, metadata-free PNG subset so an approved figure will decode in the exam and print views.
export function pngSize(encoded) {
  if (typeof encoded !== 'string' || encoded.length > Math.ceil(MAX_PNG_BYTES / 3) * 4 ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) return 0;
  const png = Buffer.from(encoded, 'base64');
  if (png.length > MAX_PNG_BYTES || png.toString('base64') !== encoded ||
    !png.subarray(0, 8).equals(SIGNATURE)) return 0;

  let offset = 8, stride = 0, height = 0;
  const compressed = [];
  while (offset + 12 <= png.length) {
    const length = png.readUInt32BE(offset);
    const dataStart = offset + 8, dataEnd = dataStart + length;
    if (dataEnd + 4 > png.length || crc32(png.subarray(offset + 4, dataEnd)) !== png.readUInt32BE(dataEnd)) return 0;
    const type = png.toString('latin1', offset + 4, dataStart);
    if (offset === 8) {
      if (type !== 'IHDR' || length !== 13) return 0;
      const width = png.readUInt32BE(dataStart);
      height = png.readUInt32BE(dataStart + 4);
      const color = png[dataStart + 9];
      if (width < 1 || width > 1600 || height < 1 || height > 1200 ||
        png[dataStart + 8] !== 8 || ![2, 6].includes(color) ||
        png.subarray(dataStart + 10, dataEnd).some(byte => byte !== 0)) return 0;
      stride = 1 + width * (color === 2 ? 3 : 4);
    } else if (type === 'IDAT') {
      compressed.push(png.subarray(dataStart, dataEnd));
    } else if (type === 'IEND' && length === 0 && dataEnd + 4 === png.length && compressed.length) {
      try {
        const bytes = Buffer.concat(compressed);
        const {buffer:pixels,engine} = inflateSync(bytes, {maxOutputLength:stride * height,info:true});
        if (pixels.length !== stride * height || engine.bytesWritten !== bytes.length) return 0;
        for (let row = 0; row < height; row++) if (pixels[row * stride] > 4) return 0;
        return png.length;
      } catch {
        return 0;
      }
    } else return 0;
    offset = dataEnd + 4;
  }
  return 0;
}
