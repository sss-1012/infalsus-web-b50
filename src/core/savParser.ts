import type { BestPlay, Difficulty, SaveState } from '../types';

const RECORD_PAYLOAD_BYTES = 99;
const PLAYER_SCORE_OFFSET = 0x53;
const MAX_RECORDS = 10_000;
const MIN_RECORDS_FOR_VALIDATION = 3;
const MAX_BASENAME_BYTES = 256;
const MIN_ELEMENT_BYTES = 1 + 8 + 1 + RECORD_PAYLOAD_BYTES;
export const MAX_SAVE_FILE_BYTES = 64 * 1024 * 1024;

const DIFFICULTY_BY_FLAG: Record<number, { index: number; name: Difficulty }> = {
  1: { index: 0, name: 'minimal' },
  2: { index: 1, name: 'evolved' },
  4: { index: 2, name: 'ultimate' },
  8: { index: 3, name: 'forbidden' },
};

class BinaryReader {
  private readonly view: DataView;
  private readonly bytes: Uint8Array;

  constructor(bytes: Uint8Array) {
    this.bytes = bytes;
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }

  get length(): number {
    return this.bytes.byteLength;
  }

  hasRange(offset: number, length: number): boolean {
    return (
      Number.isInteger(offset) &&
      Number.isInteger(length) &&
      offset >= 0 &&
      length >= 0 &&
      offset <= this.length - length
    );
  }

  readUint8(offset: number): number {
    return this.view.getUint8(offset);
  }

  readUint16LE(offset: number): number {
    return this.view.getUint16(offset, true);
  }

  readInt32LE(offset: number): number {
    return this.view.getInt32(offset, true);
  }

  readBigInt64LE(offset: number): bigint {
    return this.view.getBigInt64(offset, true);
  }

  readBytes(offset: number, length: number): Uint8Array {
    return this.bytes.subarray(offset, offset + length);
  }
}

function readAsciiBaseName(reader: BinaryReader, stringOffset: number): string | null {
  if (!reader.hasRange(stringOffset, 8)) return null;

  const encodedLength = reader.readInt32LE(stringOffset);
  const byteLength = reader.readInt32LE(stringOffset + 4);
  if (
    byteLength < 1 ||
    byteLength > MAX_BASENAME_BYTES ||
    encodedLength !== -(byteLength + 1) ||
    !reader.hasRange(stringOffset + 8, byteLength)
  ) {
    return null;
  }

  const bytes = reader.readBytes(stringOffset + 8, byteLength);
  let name = '';
  for (const byte of bytes) {
    if (byte < 0x20 || byte > 0x7e) return null;
    name += String.fromCharCode(byte);
  }
  return name;
}

function parseElement(reader: BinaryReader, elementOffset: number): { play: BestPlay; nextOffset: number } | null {
  if (!reader.hasRange(elementOffset, 1)) return null;

  const baseName = readAsciiBaseName(reader, elementOffset + 1);
  if (baseName === null) return null;

  const payloadOffset = elementOffset + 1 + 8 + baseName.length;
  if (!reader.hasRange(payloadOffset, RECORD_PAYLOAD_BYTES)) return null;

  const songId = reader.readUint16LE(payloadOffset);
  const difficultyFlag = reader.readUint8(payloadOffset + 2);
  const repeatedSongId = reader.readUint16LE(payloadOffset + 3);
  const repeatedDifficultyFlag = reader.readUint8(payloadOffset + 5);
  const lampStatus = reader.readUint8(payloadOffset + 6);

  const diff = DIFFICULTY_BY_FLAG[difficultyFlag];
  if (
    songId !== repeatedSongId ||
    difficultyFlag !== repeatedDifficultyFlag ||
    !diff ||
    (lampStatus !== 0 && lampStatus !== 1 && lampStatus !== 2)
  ) {
    return null;
  }

  const rawScore = reader.readBigInt64LE(payloadOffset + PLAYER_SCORE_OFFSET);
  if (rawScore < 0n) return null;

  const lamp = lampStatus === 2 ? 2 : 1;
  const play: BestPlay = {
    songId: String(songId),
    difficulty: diff.name,
    chartId: `${baseName}${diff.index}`,
    score: Number(rawScore),
    lamp,
    source: 'sav',
  };

  return {
    play,
    nextOffset: payloadOffset + RECORD_PAYLOAD_BYTES,
  };
}

function parseCandidate(
  reader: BinaryReader,
  firstElementOffset: number,
  expectedCount: number,
): BestPlay[] | null {
  if (
    expectedCount < MIN_RECORDS_FOR_VALIDATION ||
    expectedCount > MAX_RECORDS ||
    expectedCount * MIN_ELEMENT_BYTES > reader.length - firstElementOffset
  ) {
    return null;
  }

  const plays: BestPlay[] = [];
  const seen = new Set<string>();
  let elementOffset = firstElementOffset;

  for (let i = 0; i < expectedCount; i += 1) {
    const parsed = parseElement(reader, elementOffset);
    if (!parsed) return null;

    const identity = `${parsed.play.songId}:${parsed.play.difficulty}`;
    if (seen.has(identity)) return null;
    seen.add(identity);
    plays.push(parsed.play);
    elementOffset = parsed.nextOffset;
  }

  return plays;
}

/**
 * 解析 In Falsus 原版二进制存档（兼容 savestate_V3.sav ~ savestate_V6.sav）。
 * 算法参考开源项目 unknwonnn003/infalsus-b50 (MIT License)。
 */
export function parseNativeSaveFile(input: ArrayBuffer | Uint8Array): SaveState {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (bytes.byteLength > MAX_SAVE_FILE_BYTES) {
    throw new Error('存档文件过大，不像是一份有效的 In Falsus 存档');
  }
  if (bytes.byteLength < 4 + MIN_RECORDS_FOR_VALIDATION * MIN_ELEMENT_BYTES) {
    throw new Error('文件过小，里面没有足够的成绩记录');
  }

  const reader = new BinaryReader(bytes);
  const candidates: BestPlay[][] = [];

  for (
    let firstElementOffset = 4;
    firstElementOffset <= reader.length - MIN_ELEMENT_BYTES;
    firstElementOffset += 1
  ) {
    const declaredCount = reader.readInt32LE(firstElementOffset - 4);
    if (
      declaredCount < MIN_RECORDS_FOR_VALIDATION ||
      declaredCount > MAX_RECORDS ||
      declaredCount * MIN_ELEMENT_BYTES > reader.length - firstElementOffset
    ) {
      continue;
    }

    const candidate = parseCandidate(reader, firstElementOffset, declaredCount);
    if (candidate !== null) candidates.push(candidate);
  }

  if (candidates.length === 0) {
    throw new Error('未能在 .sav 文件中识别出成绩记录数组（可能损坏或为暂不支持的新格式）');
  }
  if (candidates.length !== 1) {
    throw new Error('在 .sav 文件中发现了多个候选成绩数组，无法确定应使用哪一组');
  }

  return {
    schemaVersion: 1,
    rule: 'native-sav',
    importedAt: new Date().toISOString(),
    bestPlays: candidates[0]!,
  };
}
