import type { BestPlay, ChartConstant, ConstantSource, RatedPlay, SongMeta } from '../types';

export const DIFFICULTIES = ['minimal', 'evolved', 'ultimate', 'forbidden'] as const;
export const DIFFICULTY_LABEL: Record<string, string> = {
  minimal: 'MIN',
  evolved: 'EVO',
  ultimate: 'ULT',
  forbidden: 'FBD',
};
export const DIFFICULTY_FULL: Record<string, string> = {
  minimal: 'MINIMAL',
  evolved: 'EVOLVED',
  ultimate: 'ULTIMATE',
  forbidden: 'FORBIDDEN',
};
export const DIFFICULTY_COLOR: Record<string, string> = {
  minimal: '#70d6c7',
  evolved: '#f1c76a',
  ultimate: '#fa8496',
  forbidden: '#be9cff',
};
export const COMPLETION_LABEL: Record<number, string> = {
  4: 'PERFECT DIVE',
  3: 'FULL LINK',
  2: 'DIVE CLEARED',
  1: 'DIVE FAILED',
  0: '未完成',
};

export const MAXIMUM_PERFORMANCE = 2.2;
export interface PttTierInfo {
  tier: number;
  min: number;
  name: string;
  stars: number;
  color: string;
  badge: string;
}

export const PTT_TIER_INFO: PttTierInfo[] = [
  { tier: 0, min: 0, name: '青框', stars: 0, color: '#86dbe8', badge: './assets/badges/rating_0.png' },
  { tier: 1, min: 4, name: '绿框', stars: 0, color: '#91dda8', badge: './assets/badges/rating_1.png' },
  { tier: 2, min: 8, name: '浅紫框', stars: 0, color: '#c5b7ec', badge: './assets/badges/rating_2.png' },
  { tier: 3, min: 11, name: '紫框', stars: 0, color: '#bc94eb', badge: './assets/badges/rating_3.png' },
  { tier: 4, min: 12, name: '红框', stars: 0, color: '#f28c98', badge: './assets/badges/rating_4.png' },
  { tier: 5, min: 13, name: '粉框', stars: 1, color: '#f3b5da', badge: './assets/badges/rating_5.png' },
  { tier: 6, min: 13.5, name: '粉框', stars: 2, color: '#f39fcf', badge: './assets/badges/rating_6.png' },
  { tier: 7, min: 14, name: '玫红框', stars: 3, color: '#ff88bc', badge: './assets/badges/rating_7.png' },
];

export function pttTier(value: number): number {
  let tier = 0;
  for (let i = 1; i < PTT_TIER_INFO.length; i += 1) {
    if (value >= PTT_TIER_INFO[i]!.min) tier = i;
  }
  return tier;
}

export function pttTierInfo(value: number): PttTierInfo {
  return PTT_TIER_INFO[pttTier(value)] ?? PTT_TIER_INFO[0]!;
}

export function pttTierLabel(info: PttTierInfo): string {
  return info.stars > 0 ? `${info.name} · ${'★'.repeat(info.stars)}` : `${info.name} · 无星`;
}

export function pttColor(value: number): string {
  return pttTierInfo(value).color;
}

export function scoreGrade(score: number): { label: string; color: string } {
  if (score >= 99_000_000) return { label: 'EX+', color: '#ff88bc' };
  if (score >= 98_000_000) return { label: 'EX', color: '#f3b5da' };
  if (score >= 95_000_000) return { label: 'AA', color: '#be9cff' };
  if (score >= 92_000_000) return { label: 'A', color: '#86dbe8' };
  if (score >= 89_000_000) return { label: 'B', color: '#91dda8' };
  if (score >= 86_000_000) return { label: 'C', color: '#f1c76a' };
  return { label: 'D', color: '#9aa4b8' };
}

/**
 * 与 PotentialCalculator.CompletionLamp 一致：
 * DiveCleared (2) 及以上为 2 (+0.2 bonus)，其余为 1 (+0)。
 */
export function resolveLamp(play: BestPlay): number {
  if (play.resultClear !== undefined) {
    return play.resultClear >= 2 ? 2 : 1;
  }
  if (play.lamp !== undefined) {
    return play.lamp >= 2 ? 2 : 1;
  }
  return 1;
}

/**
 * 与 PotentialCalculator.Performance 一致：
 * 游戏 100,000,000 分对应 Arcaea 10,000,000 分。
 * 中间结果保留浮点精度，仅在展示边界截断到三位小数。
 */
export function performance(score: number, lamp: number): number {
  const bonus = lamp === 2 ? 0.2 : 0;
  if (score >= 100_000_000) return 2 + bonus;
  if (score >= 98_000_000) return 1 + (score - 98_000_000) / 2_000_000 + bonus;
  return (score - 95_000_000) / 3_000_000 + bonus;
}

/** 向下截断到 3 位小数（不四舍五入），对齐 PotentialCalculator.Format。 */
export function truncate3(n: number): number {
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.floor((n + 1e-12) * 1000) / 1000;
}

export function format3(n: number): string {
  return truncate3(n).toFixed(3);
}

export function formatConstant(c: number): string {
  return Number.isFinite(c) ? c.toFixed(1) : '--.-';
}

export function resolveConstant(
  play: BestPlay,
  source: ConstantSource,
  constants: ChartConstant[],
  officialFallback?: ChartConstant[],
): number | undefined {
  const found =
    source === 'anxiaoli'
      ? constants.find((c) => c.songId === play.songId && c.difficulty === play.difficulty)
      : constants.find((c) => c.chartId === play.chartId);
  if (found) return found.constant;
  if (officialFallback) {
    const off = officialFallback.find(
      (c) =>
        c.chartId === play.chartId ||
        (c.songId === play.songId && c.difficulty === play.difficulty),
    );
    if (off) return off.constant;
  }
  if (source === 'official' && play.constant !== undefined && Number.isFinite(play.constant)) {
    return Math.floor(play.constant);
  }
  return undefined;
}

/** 与 PotentialProfile.Prefer 一致：先比未截零表现，同表现优先已知的较早时间。 */
function preferPlay(candidate: BestPlay, previous: BestPlay): boolean {
  const candPerf = performance(candidate.score, resolveLamp(candidate));
  const prevPerf = performance(previous.score, resolveLamp(previous));
  if (Math.abs(candPerf - prevPerf) > 1e-12) {
    return candPerf > prevPerf;
  }
  if (!candidate.achievedAt) return false;
  if (!previous.achievedAt) return true;
  return Date.parse(candidate.achievedAt) < Date.parse(previous.achievedAt);
}

export function calculate(
  plays: BestPlay[],
  source: ConstantSource,
  constants: ChartConstant[],
  songs: SongMeta[],
  officialFallback?: ChartConstant[],
) {
  const songMap = new Map(songs.map((s) => [s.songId, s]));
  const bestByChart = new Map<string, BestPlay>();
  for (const p of plays) {
    const key = `${p.songId}:${p.difficulty}:${p.chartId}`;
    const old = bestByChart.get(key);
    if (!old || preferPlay(p, old)) {
      bestByChart.set(key, p);
    }
  }

  const rated: RatedPlay[] = [...bestByChart.values()]
    .flatMap((p) => {
      const c = resolveConstant(p, source, constants, officialFallback);
      if (c === undefined || !Number.isFinite(c) || c < 0) return [];
      const officialEntry = officialFallback?.find(
        (o) =>
          o.chartId === p.chartId || (o.songId === p.songId && o.difficulty === p.difficulty),
      );
      const lamp = resolveLamp(p);
      const perf = performance(p.score, lamp);
      const song = songMap.get(p.songId);
      return [
        {
          ...p,
          resolvedLamp: lamp,
          constantValue: c,
          officialLevel: officialEntry?.level ?? (source === 'official' ? Math.floor(c) : undefined),
          title: song?.title ?? p.chartId,
          artist: song?.artist ?? `Song #${p.songId}`,
          cover: song?.cover,
          rating: perf,
          performance: perf,
          ptt: Math.max(0, c + perf),
        },
      ];
    })
    .sort((a, b) => {
      if (b.ptt !== a.ptt) return b.ptt - a.ptt;
      const sa = Number(a.songId);
      const sb = Number(b.songId);
      if (Number.isFinite(sa) && Number.isFinite(sb) && sa !== sb) return sa - sb;
      return b.score - a.score;
    });

  const b50 = rated.slice(0, 50);
  const b10 = rated.slice(0, 10);
  const sum = (xs: { ptt: number }[]) => xs.reduce((a, p) => a + p.ptt, 0);
  const ptt = (sum(b50) + sum(b10)) / 60;

  // 按当前定数表（缺项回退官方等级）全部可用谱面的 C + 2.2 计算理论上限
  const maxByKey = new Map<string, number>();
  if (officialFallback) {
    for (const c of officialFallback) {
      if (Number.isFinite(c.constant) && c.constant >= 0) {
        maxByKey.set(`${c.songId}:${c.difficulty}`, c.constant);
      }
    }
  }
  for (const c of constants) {
    if (Number.isFinite(c.constant) && c.constant >= 0) {
      maxByKey.set(`${c.songId}:${c.difficulty}`, c.constant);
    }
  }
  const maxPool = [...maxByKey.values()]
    .map((c) => c + MAXIMUM_PERFORMANCE)
    .sort((a, b) => b - a);
  const max50 = maxPool.slice(0, 50);
  const max10 = maxPool.slice(0, 10);
  const maxSum = (xs: number[]) => xs.reduce((a, v) => a + v, 0);
  const theoreticalMax = (maxSum(max50) + maxSum(max10)) / 60;

  return {
    rated,
    b50,
    b10,
    ptt: truncate3(ptt),
    rawPtt: ptt,
    b50Avg: sum(b50) / 50,
    b10Avg: sum(b10) / 10,
    theoreticalMax: truncate3(theoreticalMax),
    catalogCount: maxByKey.size,
    unmatched: bestByChart.size - rated.length,
  };
}
