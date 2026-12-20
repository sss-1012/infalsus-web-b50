export type Difficulty = 'minimal' | 'evolved' | 'ultimate' | 'forbidden';
export type ConstantSource = 'official' | 'anxiaoli' | 'menglei';

export interface BestPlay {
  songId: string;
  difficulty: Difficulty;
  chartId: string;
  score: number;
  lamp?: number;
  resultClear?: number;
  constant?: number;
  potential?: number;
  achievedAt?: string | null;
  source?: string;
}

export interface SongMeta {
  songId: string;
  title: string;
  artist?: string;
  cover?: string;
  charts?: Partial<Record<Difficulty, string>>;
}

export interface ChartConstant {
  chartId: string;
  songId: string;
  difficulty: Difficulty;
  level?: number;
  constant: number;
}

export interface RatedPlay extends BestPlay {
  title: string;
  artist: string;
  cover?: string;
  officialLevel?: number;
  rating: number;
  performance: number;
  ptt: number;
  constantValue: number;
  resolvedLamp: number;
}

export interface SaveState {
  schemaVersion: number;
  rule?: string;
  importedAt?: string;
  bestPlays: BestPlay[];
  skippedSummary?: number;
}
