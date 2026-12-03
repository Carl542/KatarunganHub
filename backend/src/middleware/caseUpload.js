import { randomUUID } from "node:crypto";
import { extname } from "node:path";
import multer from "multer";

const MAX_FILE_SIZE = 10 * 1024 * 1024;
const PNG_SIGNATURE = Buffer.from("89504e470d0a1a0a", "hex");
const PNG_CRC_TABLE = Uint32Array.from({ length: 256 }, (_, byte) => {
  let crc = byte;
  for (let bit = 0; bit < 8; bit++) {
    crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  return crc;
});

function isPdf(file) {
  if (!/^%PDF-(?:1\.[0-7]|2\.0)[\r\n]/.test(file.toString("latin1", 0, 12))) return false;
  const tail = file.subarray(-4096).toString("latin1");
  const trailer = /startxref[\t\n\f\r ]+(\d+)[\t\n\f\r ]+%%EOF[\t\n\f\r ]*$/.exec(tail);
  if (!trailer) return false;

  const offset = Number(trailer[1]);
  const trailerOffset = file.length - tail.length + trailer.index;
  if (offset < 9 || offset >= trailerOffset) return false;
  const reference = file.toString("latin1", offset, Math.min(offset + 1024, trailerOffset));
  return /^xref[\t\r\n ]+\d+[\t ]+\d+/.test(reference)
    || /^\d+\s+\d+\s+obj\s*<<[\s\S]*?\/Type\s*\/XRef\b/.test(reference);
}

function isPng(file) {
  if (file.length < 45 || !file.subarray(0, 8).equals(PNG_SIGNATURE)) return false;
  if (file.readUInt32BE(8) !== 13 || file.toString("latin1", 12, 16) !== "IHDR") return false;
  if (!file.readUInt32BE(16) || !file.readUInt32BE(20)) return false;

  let imageBytes = 0;
  for (let offset = 8; offset + 12 <= file.length;) {
    const size = file.readUInt32BE(offset);
    const type = file.toString("latin1", offset + 4, offset + 8);
    const checksumOffset = offset + 8 + size;
    if (checksumOffset + 4 > file.length || (offset !== 8 && type === "IHDR")) return false;

    let crc = 0xffffffff;
    for (let index = offset + 4; index < checksumOffset; index++) {
      crc = PNG_CRC_TABLE[(crc ^ file[index]) & 0xff] ^ (crc >>> 8);
    }
    if (((crc ^ 0xffffffff) >>> 0) !== file.readUInt32BE(checksumOffset)) return false;

    offset = checksumOffset + 4;
    if (type === "IDAT") imageBytes += size;
    if (type === "IEND") return size === 0 && imageBytes > 0 && offset === file.length;
  }
  return false;
}

function isJpeg(file) {
  if (file.length < 12 || file.readUInt16BE(0) !== 0xffd8 || file.readUInt16BE(file.length - 2) !== 0xffd9) {
    return false;
  }

  let hasFrame = false;
  for (let offset = 2; offset + 4 < file.length;) {
    if (file[offset++] !== 0xff) return false;
    while (file[offset] === 0xff) offset++;
    const marker = file[offset++];
    if (offset + 2 > file.length) return false;
    const size = file.readUInt16BE(offset);
    if (size < 2 || offset + size > file.length - 2) return false;
    if (marker === 0xda) return hasFrame && size >= 6 && offset + size < file.length - 2;
    if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(marker)) {
      if (size < 8 || !file.readUInt16BE(offset + 3) || !file.readUInt16BE(offset + 5)) return false;
      hasFrame = true;
    }
    offset += size;
  }
  return false;
}

function isWebp(file) {
  if (file.length < 26 || file.toString("latin1", 0, 4) !== "RIFF"
    || file.toString("latin1", 8, 12) !== "WEBP" || file.readUInt32LE(4) !== file.length - 8) return false;

  let hasImage = false;
  let offset = 12;
  while (offset + 8 <= file.length) {
    const type = file.toString("latin1", offset, offset + 4);
    const size = file.readUInt32LE(offset + 4);
    const data = offset + 8;
    offset = data + size + size % 2;
    if (offset > file.length) return false;
    if (type === "VP8 ") {
      if (size < 10 || file.readUIntBE(data + 3, 3) !== 0x9d012a) return false;
      hasImage = true;
    }
    if (type === "VP8L") {
      if (size < 5 || file[data] !== 0x2f) return false;
      hasImage = true;
    }
  }
  return hasImage && offset === file.length;
}

const jpeg = { mime: "image/jpeg", validate: isJpeg };
const FILE_TYPES = new Map([
  [".pdf", { mime: "application/pdf", validate: isPdf }],
  [".png", { mime: "image/png", validate: isPng }],
  [".jpg", jpeg],
  [".jpeg", jpeg],
  [".webp", { mime: "image/webp", validate: isWebp }],
]);

export function safeFilename(filename, fallback) {
  const basename = (filename || "").split(/[\\/]/).pop();
  const clean = basename.replace(/[^a-zA-Z0-9._ -]/g, "_").trim().replace(/^\.+/, "").slice(0, 120);
  return clean || fallback;
}

const upload = multer({
  storage: multer.memoryStorage(),
  // Busboy signals truncation at the threshold. Reserve one byte to accept exactly 10 MB.
  limits: { fileSize: MAX_FILE_SIZE + 1 },
}).single("file");

export function validateCaseUpload(req, res, next) {
  upload(req, res, (error) => {
    if (error?.code === "LIMIT_FILE_SIZE") {
      return res.status(413).json({ error: "File exceeds the 10 MB limit" });
    }
    if (error) return res.status(400).json({ error: "Invalid multipart upload" });
    if (Object.hasOwn(req.body ?? {}, "file")) {
      return res.status(400).json({ error: "Expected a file attachment" });
    }
    if (!req.file) return next();

    const { originalname, mimetype, buffer } = req.file;
    if (!buffer.length) return res.status(400).json({ error: "File is empty" });

    const extension = extname(originalname).toLowerCase();
    const type = FILE_TYPES.get(extension);
    if (!type || type.mime !== mimetype || !type.validate(buffer)) {
      return res.status(415).json({ error: "File must be a valid PDF, PNG, JPEG, or WebP with a matching extension and MIME type" });
    }

    const stem = originalname.slice(0, -extension.length);
    req.caseUpload = {
      buffer,
      contentType: type.mime,
      originalFilename: safeFilename(stem, "attachment") + extension,
      storageFilename: randomUUID() + extension,
    };
    return next();
  });
}
