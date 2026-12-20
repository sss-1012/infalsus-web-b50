import type { BestPlay, Difficulty, SaveState } from '../types';

const DIFFICULTY_BY_BIT: Record<number, Difficulty> = {
  1: 'minimal',
  2: 'evolved',
  4: 'ultimate',
  8: 'forbidden',
};

const VALID_DIFFICULTIES = new Set<Difficulty>(['minimal', 'evolved', 'ultimate', 'forbidden']);

function parseDifficulty(value: unknown): Difficulty | null {
  if (typeof value === 'number' && value in DIFFICULTY_BY_BIT) {
    return DIFFICULTY_BY_BIT[value];
  }
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase() as Difficulty;
    if (VALID_DIFFICULTIES.has(normalized)) return normalized;
    const asNum = Number(normalized);
    if (Number.isInteger(asNum) && asNum in DIFFICULTY_BY_BIT) {
      return DIFFICULTY_BY_BIT[asNum];
    }
  }
  return null;
}

function parseSongId(value: unknown): string | null {
  if (typeof value === 'number' && Number.isInteger(value) && value > 0) {
    return String(value);
  }
  if (typeof value === 'string' && value.trim().length > 0) {
    return value.trim();
  }
  return null;
}

export function parseSave(raw: unknown): SaveState {
  if (!raw || typeof raw !== 'object') {
    throw new Error('文件内容不是有效 JSON 对象');
  }
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.bestPlays)) {
    throw new Error('缺少 bestPlays 数组：请导入 PotentialSystem 生成的 savestate_ptt_v1.json');
  }

  let skippedSummary = 0;
  const bestPlays: BestPlay[] = [];

  obj.bestPlays.forEach((entry: unknown, index: number) => {
    if (!entry || typeof entry !== 'object') {
      throw new Error(`第 ${index + 1} 条成绩格式错误`);
    }
    const v = entry as Record<string, unknown>;

    // 兼容旧版 v1 文件：按 PotentialProfile.cs 丢弃退役的 summary 条目
    if (v.source === 'summary') {
      skippedSummary += 1;
      return;
    }

    const songId = parseSongId(v.songId);
    const difficulty = parseDifficulty(v.difficulty);
    const chartId = typeof v.chartId === 'string' ? v.chartId.trim() : '';
    if (!songId || !difficulty || !chartId) {
      throw new Error(`第 ${index + 1} 条成绩缺少有效的 songId / chartId / difficulty`);
    }

    const score = typeof v.score === 'string' ? Number(v.score) : Number(v.score);
    if (!Number.isFinite(score) || score < 0) {
      throw new Error(`第 ${index + 1} 条成绩分数无效`);
    }

    const resultClear =
      v.resultClear === undefined || v.resultClear === null ? undefined : Number(v.resultClear);
    const lamp =
      v.lamp === undefined || v.lamp === null
        ? undefined
        : Number(v.lamp);
    const constant =
      v.constant === undefined || v.constant === null ? undefined : Number(v.constant);
    const potential =
      v.potential === undefined || v.potential === null ? undefined : Number(v.potential);

    if (resultClear !== undefined && (!Number.isInteger(resultClear) || resultClear < 0 || resultClear > 4)) {
      throw new Error(`第 ${index + 1} 条成绩的 resultClear 超出 0~4 范围`);
    }
    if (lamp !== undefined && (!Number.isInteger(lamp) || lamp < 0 || lamp > 2)) {
      throw new Error(`第 ${index + 1} 条成绩的 lamp 超出 0~2 范围`);
    }

    bestPlays.push({
      songId,
      difficulty,
      chartId,
      score,
      lamp,
      resultClear,
      constant: constant !== undefined && Number.isFinite(constant) ? constant : undefined,
      potential: potential !== undefined && Number.isFinite(potential) ? potential : undefined,
      achievedAt: typeof v.achievedAt === 'string' ? v.achievedAt : null,
      source: typeof v.source === 'string' ? v.source : undefined,
    });
  });

  return {
    schemaVersion: Number(obj.schemaVersion ?? 1),
    rule: typeof obj.rule === 'string' ? obj.rule : '',
    importedAt: typeof obj.importedAt === 'string' ? obj.importedAt : '',
    bestPlays,
    skippedSummary,
  };
}
