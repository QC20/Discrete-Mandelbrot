// Insert tEXt chunks into a PNG so an exported image carries the location it
// was rendered from (as mandelbrot.site does). Readable with `exiftool` or any
// PNG inspector; the "Source" key holds a link that reopens the view.

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

/** png: Uint8Array of a PNG file. entries: { keyword: text } (Latin-1). */
export function addTextChunks(png, entries) {
  const enc = (s) => Uint8Array.from(s, (ch) => ch.charCodeAt(0) & 0xff);
  const chunks = Object.entries(entries).map(([k, v]) => {
    const kw = enc(k), tx = enc(v);
    const data = new Uint8Array(kw.length + 1 + tx.length);
    data.set(kw, 0);
    data.set(tx, kw.length + 1);
    return chunk('tEXt', data);
  });
  // Insert right after IHDR (8-byte signature + 25-byte IHDR chunk).
  const at = 33;
  const extra = chunks.reduce((n, c) => n + c.length, 0);
  const out = new Uint8Array(png.length + extra);
  out.set(png.subarray(0, at), 0);
  let o = at;
  for (const c of chunks) { out.set(c, o); o += c.length; }
  out.set(png.subarray(at), o);
  return out;
}
