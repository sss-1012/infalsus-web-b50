import songsData from './songs.json';
import official from './constants/official.json';
import anxiaoli from './constants/anxiaoli.json';
import menglei from './constants/menglei-v6.json';
import type { ChartConstant, ConstantSource, Difficulty, SongMeta } from '../types';

const ANXIAOLI_URL =
  'https://api.github.com/repos/Anling20/InFalsusTools_Data/contents/constants.json?ref=main';

const VALID_DIFFS = new Set<Difficulty>(['minimal', 'evolved', 'ultimate', 'forbidden']);

const normalize = (raw: unknown): ChartConstant[] => {
  const charts = (raw as { charts?: Array<Record<string, unknown>> })?.charts ?? [];
  return charts
    .map((x) => {
      const value = x.constant !== undefined ? Number(x.constant) : Number(x.level);
      return {
        chartId: String(x.chartId ?? ''),
        songId: String(x.songId ?? ''),
        difficulty: x.difficulty as Difficulty,
        level: x.level !== undefined ? Number(x.level) : undefined,
        constant: value,
      };
    })
    .filter((x) => x.chartId && VALID_DIFFS.has(x.difficulty) && Number.isFinite(x.constant));
};

export const songs: SongMeta[] = ((songsData as { songs?: SongMeta[] })?.songs ?? []);

export const bundledConstantsBySource: Record<ConstantSource, ChartConstant[]> = {
  official: normalize(official),
  anxiaoli: normalize(anxiaoli),
  menglei: normalize(menglei),
};

export const CONSTANT_SOURCE_LABEL: Record<ConstantSource, string> = {
  official: '官方等级',
  anxiaoli: '安小璃',
  menglei: '萌泪酱 v6',
};

/**
 * 从上游 GitHub 拉取最新的安小璃社区定数表，校验失败或网络超时则抛出异常由调用方回退本地内置表。
 */
export async function fetchLatestAnXiaoLi(): Promise<ChartConstant[]> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch(ANXIAOLI_URL, {
      headers: { Accept: 'application/vnd.github.raw+json' },
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as Record<string, Record<string, unknown>>;
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      throw new Error('远端安小璃定数格式无效');
    }
    const charts: ChartConstant[] = [];
    for (const [songId, diffs] of Object.entries(data)) {
      if (!diffs || typeof diffs !== 'object') continue;
      for (const [diff, val] of Object.entries(diffs)) {
        const constant = Number(val);
        if (VALID_DIFFS.has(diff as Difficulty) && Number.isFinite(constant) && constant >= 0 && constant <= 100) {
          charts.push({
            chartId: `${songId}:${diff}`,
            songId,
            difficulty: diff as Difficulty,
            constant,
          });
        }
      }
    }
    if (charts.length === 0) throw new Error('远端安小璃定数表为空');
    return charts;
  } finally {
    window.clearTimeout(timer);
  }
}
