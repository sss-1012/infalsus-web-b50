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
const PTT_TIER_THRESHOLDS = [0, 4, 8, 11, 12, 13, 13.5, 14];
const PTT_TIER_COLORS = [
  '#86dbe8',
  '#91dda8',
  '#c5b7ec',
  '#bc94eb',
  '#f28c98',
  '#f3b5da',
  '#f39fcf',
  '#ff88bc',
];

export function pttTier(value: number): number {
  let tier = 0;
  for (let i = 1; i < PTT_TIER_THRESHOLDS.length; i += 1) {
    if (value >= PTT_TIER_THRESHOLDS[i]) tier = i;
  }
  return tier;
}

export function pttColor(value: number): string {
  return PTT_TIER_COLORS[pttTier(value)] ?? '#c9c2d4';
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
      const lamp = resolveLamp(p);
      const perf = performance(p.score, lamp);
      const song = songMap.get(p.songId);
      return [
        {
          ...p,
          resolvedLamp: lamp,
          constantValue: c,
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
