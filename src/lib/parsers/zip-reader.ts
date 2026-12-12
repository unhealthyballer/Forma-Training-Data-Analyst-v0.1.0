import { Inflate } from 'fflate';
import {
  AppleHealthStreamParser,
  type AppleHealthParseOutput,
} from '@/lib/parsers/apple-health-stream';

export interface RandomAccessReader {
  readonly size: number;
  readSlice(offset: number, length: number): Promise<Uint8Array>;
}

export interface ZipEntryInfo {
  name: string;
  compressionMethod: number;
  compressedSize: number;
  uncompressedSize: number;
  localHeaderOffset: number;
}

export interface StreamProgress {
  phase: 'scanning_zip' | 'streaming_xml' | 'finalizing';
  bytesProcessed: number;
  totalBytes: number;
  linesScanned: number;
  workoutsFound: number;
  selectedEntryName?: string;
}

export function createBlobReader(blob: Blob): RandomAccessReader {
  return {
    size: blob.size,
    async readSlice(offset: number, length: number): Promise<Uint8Array> {
      const end = Math.min(blob.size, offset + length);
      const buf = await blob.slice(offset, end).arrayBuffer();
      return new Uint8Array(buf);
    },
  };
}

function readU16(view: DataView, off: number): number {
  return view.getUint16(off, true);
}

function readU32(view: DataView, off: number): number {
  return view.getUint32(off, true);
}

function readU64AsNumber(view: DataView, off: number): number {
  const lo = view.getUint32(off, true);
  const hi = view.getUint32(off + 4, true);
  return hi * 4294967296 + lo;
}

/**
 * Reads the ZIP Central Directory from the tail of the archive in O(KB) memory.
 * Supports standard ZIP and ZIP64 archives.
 */
export async function listZipEntries(reader: RandomAccessReader): Promise<ZipEntryInfo[]> {
  const tailLen = Math.min(reader.size, 65557);
  const tailStart = reader.size - tailLen;
  const tail = await reader.readSlice(tailStart, tailLen);
  const tailView = new DataView(tail.buffer, tail.byteOffset, tail.byteLength);

  // Locate End of Central Directory signature 0x06054b50 from back
  let eocdPos = -1;
  for (let i = tail.byteLength - 22; i >= 0; i--) {
    if (readU32(tailView, i) === 0x06054b50) {
      eocdPos = i;
      break;
    }
  }
  if (eocdPos === -1) {
    throw new Error('无效的 ZIP 文件：未找到中央目录结束标记（EOCD）。');
  }

  let cdSize = readU32(tailView, eocdPos + 12);
  let cdOffset = readU32(tailView, eocdPos + 16);

  // Check ZIP64 EOCD Locator (signature 0x07064b50, 20 bytes before EOCD)
  if (cdSize === 0xffffffff || cdOffset === 0xffffffff) {
    const locPos = eocdPos - 20;
    if (locPos >= 0 && readU32(tailView, locPos) === 0x07064b50) {
      const zip64EocdOffset = readU64AsNumber(tailView, locPos + 8);
      const z64 = await reader.readSlice(zip64EocdOffset, 56);
      const z64View = new DataView(z64.buffer, z64.byteOffset, z64.byteLength);
      if (readU32(z64View, 0) === 0x06064b50) {
        cdSize = readU64AsNumber(z64View, 40);
        cdOffset = readU64AsNumber(z64View, 48);
      }
    }
  }

  const cdBytes = await reader.readSlice(cdOffset, cdSize);
  const cdView = new DataView(cdBytes.buffer, cdBytes.byteOffset, cdBytes.byteLength);
  const utf8Decoder = new TextDecoder('utf-8', { fatal: false });
  const entries: ZipEntryInfo[] = [];

  let pos = 0;
  while (pos + 46 <= cdBytes.byteLength) {
    if (readU32(cdView, pos) !== 0x02014b50) break;
    const compressionMethod = readU16(cdView, pos + 10);
    let compressedSize = readU32(cdView, pos + 20);
    let uncompressedSize = readU32(cdView, pos + 24);
    const nameLen = readU16(cdView, pos + 28);
    const extraLen = readU16(cdView, pos + 30);
    const commentLen = readU16(cdView, pos + 32);
    let localHeaderOffset = readU32(cdView, pos + 42);

    const nameBytes = cdBytes.subarray(pos + 46, pos + 46 + nameLen);
    const name = utf8Decoder.decode(nameBytes);

    // Parse ZIP64 extra field (header id 0x0001) if any 32-bit field overflowed
    if (
      uncompressedSize === 0xffffffff ||
      compressedSize === 0xffffffff ||
      localHeaderOffset === 0xffffffff
    ) {
      let ePos = pos + 46 + nameLen;
      const eEnd = ePos + extraLen;
      while (ePos + 4 <= eEnd) {
        const headerId = readU16(cdView, ePos);
        const dataSize = readU16(cdView, ePos + 2);
        if (headerId === 0x0001) {
          let fPos = ePos + 4;
          if (uncompressedSize === 0xffffffff && fPos + 8 <= ePos + 4 + dataSize) {
            uncompressedSize = readU64AsNumber(cdView, fPos);
            fPos += 8;
          }
          if (compressedSize === 0xffffffff && fPos + 8 <= ePos + 4 + dataSize) {
            compressedSize = readU64AsNumber(cdView, fPos);
            fPos += 8;
          }
          if (localHeaderOffset === 0xffffffff && fPos + 8 <= ePos + 4 + dataSize) {
            localHeaderOffset = readU64AsNumber(cdView, fPos);
          }
          break;
        }
        ePos += 4 + dataSize;
      }
    }

    entries.push({
      name,
      compressionMethod,
      compressedSize,
      uncompressedSize,
      localHeaderOffset,
    });

    pos += 46 + nameLen + extraLen + commentLen;
  }

  return entries;
}

/**
 * Selects the Apple Health main XML entry regardless of locale/CP437 filename garbling.
 * Picks the largest .xml entry whose name does NOT end with _cda.xml.
 */
export function selectAppleHealthXmlEntry(entries: ZipEntryInfo[]): ZipEntryInfo | null {
  const candidates = entries.filter((e) => {
    const lower = e.name.toLowerCase();
    return lower.endsWith('.xml') && !lower.endsWith('_cda.xml') && !lower.includes('__macosx/');
  });
  if (candidates.length === 0) return null;
  candidates.sort((a, b) => b.uncompressedSize - a.uncompressedSize);
  return candidates[0];
}

/**
 * Streams ONLY the main Apple Health XML entry from a ZIP archive in bounded chunks.
 * Peak memory stays low even for 1GB+ uncompressed Apple Health exports.
 */
export async function streamParseAppleHealthZip(
  reader: RandomAccessReader,
  fileName: string,
  options?: {
    signal?: AbortSignal;
    onProgress?: (p: StreamProgress) => void;
    chunkSize?: number;
  }
): Promise<AppleHealthParseOutput & { selectedEntryName: string }> {
  const chunkSize = options?.chunkSize ?? 32 * 1024;
  options?.onProgress?.({
    phase: 'scanning_zip',
    bytesProcessed: 0,
    totalBytes: reader.size,
    linesScanned: 0,
    workoutsFound: 0,
  });

  const entries = await listZipEntries(reader);
  const target = selectAppleHealthXmlEntry(entries);
  if (!target) {
    throw new Error('ZIP 中未找到 Apple Health 主导出 XML（已排除 export_cda.xml）。');
  }

  // Read Local File Header to get exact compressed payload offset
  const lfh = await reader.readSlice(target.localHeaderOffset, 30);
  const lfhView = new DataView(lfh.buffer, lfh.byteOffset, lfh.byteLength);
  if (readU32(lfhView, 0) !== 0x04034b50) {
    throw new Error('ZIP 本地文件头损坏，无法流式解压。');
  }
  const lfhNameLen = readU16(lfhView, 26);
  const lfhExtraLen = readU16(lfhView, 28);
  const dataOffset = target.localHeaderOffset + 30 + lfhNameLen + lfhExtraLen;
  if (dataOffset + target.compressedSize > reader.size) {
    throw new Error('ZIP 条目声明长度超出文件实际大小，文件可能已截断损坏。');
  }

  const parser = new AppleHealthStreamParser();
  const textDecoder = new TextDecoder('utf-8', { fatal: false });
  let lastProgressAt = 0;
  let actualInflatedBytes = 0;

  if (target.compressionMethod === 0) {
    // Stored (uncompressed)
    let readBytes = 0;
    while (readBytes < target.compressedSize) {
      if (options?.signal?.aborted) throw new Error('导入已取消');
      const len = Math.min(chunkSize, target.compressedSize - readBytes);
      const slice = await reader.readSlice(dataOffset + readBytes, len);
      if (slice.byteLength === 0) {
        throw new Error('ZIP 文件意外截断，读取中止。');
      }
      const isFinal = readBytes + slice.byteLength >= target.compressedSize;
      actualInflatedBytes += slice.byteLength;
      parser.pushChunk(textDecoder.decode(slice, { stream: !isFinal }));
      readBytes += slice.byteLength;

      const now = Date.now();
      if (now - lastProgressAt > 150 || isFinal) {
        lastProgressAt = now;
        const st = parser.getStats();
        options?.onProgress?.({
          phase: 'streaming_xml',
          bytesProcessed: readBytes,
          totalBytes: target.compressedSize,
          linesScanned: st.linesScanned,
          workoutsFound: st.workoutsFound,
          selectedEntryName: target.name,
        });
      }
    }
  } else if (target.compressionMethod === 8) {
    // Deflate streaming
    let inflateErr: Error | null = null;
    const inflator = new Inflate((chunk, final) => {
      try {
        actualInflatedBytes += chunk.byteLength;
        parser.pushChunk(textDecoder.decode(chunk, { stream: !final }));
      } catch (err) {
        inflateErr = err instanceof Error ? err : new Error(String(err));
      }
    });

    let readBytes = 0;
    while (readBytes < target.compressedSize) {
      if (options?.signal?.aborted) throw new Error('导入已取消');
      const len = Math.min(chunkSize, target.compressedSize - readBytes);
      const slice = await reader.readSlice(dataOffset + readBytes, len);
      if (slice.byteLength === 0) {
        throw new Error('ZIP 文件意外截断，读取中止。');
      }
      const isFinal = readBytes + slice.byteLength >= target.compressedSize;
      inflator.push(slice, isFinal);
      if (inflateErr) throw inflateErr;
      readBytes += slice.byteLength;

      const now = Date.now();
      if (now - lastProgressAt > 150 || isFinal) {
        lastProgressAt = now;
        const st = parser.getStats();
        options?.onProgress?.({
          phase: 'streaming_xml',
          bytesProcessed: readBytes,
          totalBytes: target.compressedSize,
          linesScanned: st.linesScanned,
          workoutsFound: st.workoutsFound,
          selectedEntryName: target.name,
        });
      }
    }
  } else {
    throw new Error(`不支持的 ZIP 压缩算法代码：${target.compressionMethod}`);
  }

  options?.onProgress?.({
    phase: 'finalizing',
    bytesProcessed: target.compressedSize,
    totalBytes: target.compressedSize,
    ...parser.getStats(),
    selectedEntryName: target.name,
  });

  const output = parser.finish(fileName, 'apple_health_zip');
  if (
    target.uncompressedSize > 0 &&
    Math.abs(actualInflatedBytes - target.uncompressedSize) > 1024
  ) {
    output.report.warnings.push(
      `解压字节数（${actualInflatedBytes}）与 ZIP 目录声明（${target.uncompressedSize}）不一致，请确认文件完整。`
    );
  }
  return { ...output, selectedEntryName: target.name };
}

/**
 * Streams an uncompressed Apple Health .xml file directly in bounded chunks.
 */
export async function streamParseAppleHealthXml(
  reader: RandomAccessReader,
  fileName: string,
  options?: {
    signal?: AbortSignal;
    onProgress?: (p: StreamProgress) => void;
    chunkSize?: number;
  }
): Promise<AppleHealthParseOutput> {
  const chunkSize = options?.chunkSize ?? 512 * 1024;
  const parser = new AppleHealthStreamParser();
  const textDecoder = new TextDecoder('utf-8', { fatal: false });
  let readBytes = 0;
  let lastProgressAt = 0;

  while (readBytes < reader.size) {
    if (options?.signal?.aborted) throw new Error('导入已取消');
    const len = Math.min(chunkSize, reader.size - readBytes);
    const slice = await reader.readSlice(readBytes, len);
    if (slice.byteLength === 0) {
      throw new Error('XML 文件读取提前结束，文件可能已损坏。');
    }
    const isFinal = readBytes + slice.byteLength >= reader.size;
    parser.pushChunk(textDecoder.decode(slice, { stream: !isFinal }));
    readBytes += slice.byteLength;

    const now = Date.now();
    if (now - lastProgressAt > 150 || isFinal) {
      lastProgressAt = now;
      const st = parser.getStats();
      options?.onProgress?.({
        phase: 'streaming_xml',
        bytesProcessed: readBytes,
        totalBytes: reader.size,
        linesScanned: st.linesScanned,
        workoutsFound: st.workoutsFound,
      });
    }
  }

  return parser.finish(fileName, 'apple_health_xml');
}
