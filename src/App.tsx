import { useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowDownToLine,
  FileUp,
  Gauge,
  RefreshCw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  Trophy,
  UploadCloud,
} from 'lucide-react';
import {
  calculate,
  COMPLETION_LABEL,
  DIFFICULTY_COLOR,
  DIFFICULTY_FULL,
  DIFFICULTY_LABEL,
  format3,
  formatConstant,
  MAXIMUM_PERFORMANCE,
  PTT_TIER_INFO,
  pttColor,
  pttTierInfo,
  pttTierLabel,
  scoreGrade,
} from './core/calculator';
import { parseSave } from './core/parser';
import { parseNativeSaveFile } from './core/savParser';
import {
  bundledConstantsBySource,
  CONSTANT_SOURCE_LABEL,
  fetchLatestAnXiaoLi,
  songs,
} from './data/loadData';
import type { ChartConstant, ConstantSource, SaveState } from './types';

const STORAGE_SAVE_KEY = 'if-b50-save';
const STORAGE_SOURCE_KEY = 'if-b50-source';
const STORAGE_NAME_KEY = 'if-b50-name';
const STORAGE_ANXIAOLI_KEY = 'if-b50-anxiaoli-cache';

const emptySave: SaveState = { schemaVersion: 1, bestPlays: [] };

function loadInitialSave(): SaveState {
  try {
    const raw = localStorage.getItem(STORAGE_SAVE_KEY);
    return raw ? parseSave(JSON.parse(raw)) : emptySave;
  } catch {
    return emptySave;
  }
}

function loadInitialSource(): ConstantSource {
  const val = localStorage.getItem(STORAGE_SOURCE_KEY);
  return val === 'official' || val === 'anxiaoli' || val === 'menglei' ? val : 'menglei';
}

function loadCachedAnXiaoLi(): ChartConstant[] | null {
  try {
    const raw = localStorage.getItem(STORAGE_ANXIAOLI_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ChartConstant[];
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : null;
  } catch {
    return null;
  }
}

function App() {
  const [save, setSave] = useState<SaveState>(loadInitialSave);
  const [source, setSource] = useState<ConstantSource>(loadInitialSource);
  const [nickname, setNickname] = useState(localStorage.getItem(STORAGE_NAME_KEY) || 'PLAYER');
  const [anxiaoliRemote, setAnxiaoliRemote] = useState<ChartConstant[] | null>(loadCachedAnXiaoLi);
  const [updatingConstants, setUpdatingConstants] = useState(false);
  const [query, setQuery] = useState('');
  const [difficulty, setDifficulty] = useState('all');
  const [tab, setTab] = useState<'b50' | 'all' | 'analysis'>('b50');
  const [message, setMessage] = useState('');
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const activeConstants = useMemo(() => {
    if (source === 'anxiaoli' && anxiaoliRemote) return anxiaoliRemote;
    return bundledConstantsBySource[source];
  }, [source, anxiaoliRemote]);

  const result = useMemo(
    () =>
      calculate(
        save.bestPlays,
        source,
        activeConstants,
        songs,
        bundledConstantsBySource.official,
      ),
    [save, source, activeConstants],
  );

  const rows = tab === 'b50' ? result.b50 : result.rated;
  const visible = rows.filter(
    (p) =>
      (difficulty === 'all' || p.difficulty === difficulty) &&
      `${p.title} ${p.artist} ${p.chartId} ${p.songId}`
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );

  function setConst(v: ConstantSource) {
    setSource(v);
    localStorage.setItem(STORAGE_SOURCE_KEY, v);
  }

  function importFile(file?: File) {
    if (!file) return;
    const isSav = file.name.toLowerCase().endsWith('.sav');
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = isSav
          ? parseNativeSaveFile(reader.result as ArrayBuffer)
          : parseSave(JSON.parse(String(reader.result)));
        setSave(parsed);
        localStorage.setItem(STORAGE_SAVE_KEY, JSON.stringify(parsed));
        const extra = parsed.skippedSummary
          ? `（已跳过 ${parsed.skippedSummary} 条旧 summary 记录）`
          : '';
        setMessage(`已从 ${file.name} 导入 ${parsed.bestPlays.length} 条成绩${extra}`);
      } catch (e) {
        setMessage(e instanceof Error ? `导入失败：${e.message}` : '导入失败');
      }
    };
    if (isSav) reader.readAsArrayBuffer(file);
    else reader.readAsText(file);
  }

  function clearData() {
    setSave(emptySave);
    localStorage.removeItem(STORAGE_SAVE_KEY);
    setMessage('已清空本地保存的成绩记录');
  }

  async function refreshAnXiaoLi() {
    setUpdatingConstants(true);
    try {
      const latest = await fetchLatestAnXiaoLi();
      setAnxiaoliRemote(latest);
      localStorage.setItem(STORAGE_ANXIAOLI_KEY, JSON.stringify(latest));
      setConst('anxiaoli');
      setMessage(`已从 GitHub 更新安小璃定数表（共 ${latest.length} 条谱面）`);
    } catch (e) {
      setMessage(
        `安小璃定数更新失败，继续使用本地快照：${e instanceof Error ? e.message : '网络错误'}`,
      );
    } finally {
      setUpdatingConstants(false);
    }
  }

  function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) importFile(file);
  }

  async function exportPng() {
    const columns = 5;
    const cardW = 360;
    const cardH = 112;
    const gap = 14;
    const margin = 48;
    const headerH = 220;
    const footerH = 64;
    const rowCount = Math.max(1, Math.ceil(result.b50.length / columns));
    const width = margin * 2 + columns * cardW + (columns - 1) * gap;
    const height = headerH + rowCount * (cardH + gap) - gap + footerH;

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // 预加载当前档位徽章与 B50 曲绘封面，单张失败不阻塞导出
    const coverMap = new Map<string, HTMLImageElement>();
    const badgeImg = await new Promise<HTMLImageElement | null>((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = heroTier.badge;
    });
    await Promise.all(
      result.b50.map(
        (p) =>
          new Promise<void>((resolve) => {
            if (!p.cover) return resolve();
            const img = new Image();
            img.crossOrigin = 'anonymous';
            img.onload = () => {
              coverMap.set(p.chartId, img);
              resolve();
            };
            img.onerror = () => resolve();
            img.src = p.cover;
          }),
      ),
    );

    ctx.fillStyle = '#090d16';
    ctx.fillRect(0, 0, width, height);

    ctx.fillStyle = '#0f1624';
    ctx.fillRect(0, 0, width, 186);

    let textLeft = margin;
    if (badgeImg) {
      const bSize = 136;
      const bx = margin;
      const by = 25;
      ctx.drawImage(badgeImg, bx, by, bSize, bSize);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#1e1624';
      ctx.lineWidth = 4;
      ctx.font = 'bold 28px "DM Mono", monospace';
      const pttStr = format3(result.ptt);
      ctx.strokeText(pttStr, bx + bSize / 2, by + bSize / 2 + 10);
      ctx.fillText(pttStr, bx + bSize / 2, by + bSize / 2 + 10);
      ctx.textAlign = 'left';
      textLeft = margin + bSize + 24;
    }

    ctx.fillStyle = '#8b99b2';
    ctx.font = 'bold 18px "DM Mono", monospace';
    ctx.fillText('IN FALSUS / PLAYER BESTS · B50', textLeft, 48);

    ctx.fillStyle = '#eef3ff';
    ctx.font = 'bold 34px Manrope, Arial, sans-serif';
    ctx.fillText(nickname || 'PLAYER', textLeft, 96);

    ctx.fillStyle = heroTier.color;
    ctx.font = 'bold 54px "DM Mono", monospace';
    ctx.fillText(format3(result.ptt), textLeft, 158);
    ctx.font = 'bold 20px Manrope, Arial, sans-serif';
    ctx.fillText(pttTierLabel(heroTier), textLeft + 240, 149);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#77d7bd';
    ctx.font = 'bold 16px "DM Mono", monospace';
    ctx.fillText(`MAX ${format3(result.theoreticalMax)}`, width - margin, 56);
    ctx.fillStyle = '#aab6ca';
    ctx.font = '18px "DM Mono", monospace';
    ctx.fillText(
      `B50 AVG ${format3(result.b50Avg)}   ·   B10 AVG ${format3(result.b10Avg)}   ·   ${result.b50.length}/50`,
      width - margin,
      96,
    );
    ctx.fillStyle = '#8b99b2';
    ctx.font = '16px Manrope, Arial, sans-serif';
    ctx.fillText(
      `定数来源：${CONSTANT_SOURCE_LABEL[source]}   ·   PTT = (B50 + B10) / 60`,
      width - margin,
      150,
    );
    ctx.textAlign = 'left';

    ctx.fillStyle = '#77d7bd';
    ctx.fillRect(margin, 186, width - margin * 2, 2);

    if (result.b50.length === 0) {
      ctx.fillStyle = '#8b99b2';
      ctx.font = '20px Manrope, Arial, sans-serif';
      ctx.fillText('暂无已导入成绩', margin, headerH + 40);
    }

    result.b50.forEach((p, i) => {
      const col = i % columns;
      const row = Math.floor(i / columns);
      const x = margin + col * (cardW + gap);
      const y = headerH + row * (cardH + gap);

      ctx.fillStyle = '#151e2e';
      ctx.fillRect(x, y, cardW, cardH);
      ctx.strokeStyle = '#263248';
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 0.5, y + 0.5, cardW - 1, cardH - 1);

      const accent = DIFFICULTY_COLOR[p.difficulty];
      ctx.fillStyle = accent;
      ctx.fillRect(x, y, 4, cardH);

      const img = coverMap.get(p.chartId);
      const coverSize = 88;
      const coverX = x + 12;
      const coverY = y + 12;
      if (img) {
        ctx.drawImage(img, coverX, coverY, coverSize, coverSize);
      } else {
        ctx.fillStyle = '#0e1623';
        ctx.fillRect(coverX, coverY, coverSize, coverSize);
      }

      const tx = coverX + coverSize + 12;

      const levelTag = p.officialLevel !== undefined ? `Lv.${p.officialLevel} ` : '';
      const grade = scoreGrade(p.score);

      ctx.fillStyle = accent;
      ctx.font = 'bold 12px "DM Mono", monospace';
      ctx.fillText(`${DIFFICULTY_FULL[p.difficulty]} ${levelTag}· ${formatConstant(p.constantValue)}`, tx, y + 24);

      ctx.textAlign = 'right';
      ctx.fillStyle = pttColor(p.ptt);
      ctx.font = 'bold 18px "DM Mono", monospace';
      ctx.fillText(format3(p.ptt), x + cardW - 12, y + 25);
      ctx.textAlign = 'left';

      ctx.fillStyle = '#eef3ff';
      ctx.font = 'bold 15px Manrope, Arial, sans-serif';
      const maxTitle = p.title.length > 16 ? `${p.title.slice(0, 15)}…` : p.title;
      ctx.fillText(maxTitle, tx, y + 52);

      ctx.fillStyle = '#c5cede';
      ctx.font = 'bold 19px "DM Mono", monospace';
      ctx.fillText(p.score.toLocaleString('en-US'), tx, y + 81);
      ctx.textAlign = 'right';
      ctx.fillStyle = grade.color;
      ctx.font = 'bold 16px "DM Mono", monospace';
      ctx.fillText(grade.label, x + cardW - 12, y + 80);
      ctx.textAlign = 'left';

      ctx.fillStyle = p.resolvedLamp === 2 ? '#77d7bd' : '#8b99b2';
      ctx.font = '11px "DM Mono", monospace';
      ctx.fillText(
        p.resultClear !== undefined
          ? COMPLETION_LABEL[p.resultClear] ?? (p.resolvedLamp === 2 ? 'CLEAR' : 'DIVE')
          : p.resolvedLamp === 2
            ? 'CLEAR'
            : 'DIVE',
        tx,
        y + 100,
      );

      ctx.textAlign = 'right';
      ctx.fillStyle = '#71809b';
      ctx.font = 'bold 13px "DM Mono", monospace';
      ctx.fillText(`#${i + 1}`, x + cardW - 12, y + 100);
      ctx.textAlign = 'left';
    });

    ctx.fillStyle = '#56647c';
    ctx.font = '13px "DM Mono", monospace';
    ctx.fillText('IN FALSUS WEB B50 · Client-side calculation', margin, height - 24);
    ctx.textAlign = 'right';
    ctx.fillText(new Date().toISOString().slice(0, 16).replace('T', ' '), width - margin, height - 24);
    ctx.textAlign = 'left';

    const a = document.createElement('a');
    a.download = `in-falsus-b50-${source}.png`;
    a.href = canvas.toDataURL('image/png');
    a.click();
  }

  const improvement = [...result.rated]
    .map((p) => {
      const perfect = Math.max(0, p.constantValue + MAXIMUM_PERFORMANCE);
      return { ...p, perfect, gain: Math.max(0, perfect - p.ptt) };
    })
    .sort((a, b) => b.gain - a.gain)
    .slice(0, 15);

  const heroTier = pttTierInfo(result.ptt);
  const nextTier = PTT_TIER_INFO[heroTier.tier + 1];
  const heroPttColor = heroTier.color;

  return (
    <main
      className={dragging ? 'shell dragging' : 'shell'}
      onDragOver={(e) => {
        e.preventDefault();
        if (!dragging) setDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragging(false);
      }}
      onDrop={handleDrop}
    >
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">IF</div>
          <div>
            <b>IN FALSUS</b>
            <small>POTENTIAL ANALYZER</small>
          </div>
        </div>
        <div className="side-label">WORKSPACE</div>
        <button className={tab === 'b50' ? 'nav active' : 'nav'} onClick={() => setTab('b50')}>
          <Trophy size={17} /> Best 50
        </button>
        <button className={tab === 'all' ? 'nav active' : 'nav'} onClick={() => setTab('all')}>
          <Activity size={17} /> All Records
        </button>
        <button className={tab === 'analysis' ? 'nav active' : 'nav'} onClick={() => setTab('analysis')}>
          <Gauge size={17} /> Improvement
        </button>
        <div className="side-bottom">
          <ShieldCheck size={16} /> LOCAL PROCESSING
          <br />
          <span>存档仅保存在浏览器本地，不上传服务器。</span>
        </div>
      </aside>

      <section className="main">
        <header className="topbar">
          <div>
            <div className="eyebrow">PLAYER OVERVIEW / 01</div>
            <h1>Potential Dashboard</h1>
          </div>
          <div className="actions">
            {save.bestPlays.length > 0 && (
              <button className="secondary" onClick={clearData} title="清空本地保存的成绩">
                <Trash2 size={16} /> Clear
              </button>
            )}
            <button className="secondary" onClick={() => inputRef.current?.click()}>
              <FileUp size={16} /> Import save
            </button>
            <button className="primary" onClick={exportPng} disabled={result.b50.length === 0}>
              <ArrowDownToLine size={16} /> Export B50
            </button>
            <input
              ref={inputRef}
              hidden
              type="file"
              accept=".sav,.json,application/json,application/octet-stream"
              onChange={(e) => {
                importFile(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
          </div>
        </header>

        {message && (
          <div className="notice" onClick={() => setMessage('')}>
            {message} <span>×</span>
          </div>
        )}

        <section className="hero-grid">
          <div className="ptt-card">
            <div className="card-top">
              <span>PLAYER POTENTIAL</span>
              <span className="live-dot">● LOCAL</span>
            </div>
            <div className="ptt-hero-row">
              <div className="ptt-badge-wrap" title={`${pttTierLabel(heroTier)}（${heroTier.min.toFixed(1)}+）`}>
                <img className="ptt-badge-img" src={heroTier.badge} alt={pttTierLabel(heroTier)} />
                <span className="ptt-badge-num">{format3(result.ptt)}</span>
              </div>
              <div className="ptt-hero-meta">
                <input
                  className="nickname"
                  value={nickname}
                  onChange={(e) => {
                    setNickname(e.target.value);
                    localStorage.setItem(STORAGE_NAME_KEY, e.target.value);
                  }}
                  aria-label="Player nickname"
                />
                <div className="ptt-value-line">
                  <div className="ptt-value" style={{ color: heroPttColor }}>
                    {format3(result.ptt)}
                  </div>
                  <span
                    className="tier-pill"
                    style={{
                      color: heroPttColor,
                      borderColor: `${heroPttColor}66`,
                      background: `${heroPttColor}18`,
                    }}
                  >
                    {pttTierLabel(heroTier)}
                  </span>
                </div>
                <div className="ptt-foot">
                  <span>{CONSTANT_SOURCE_LABEL[source]}</span>
                  <span className="divider-v" />
                  <span>
                    {result.rated.length} charts matched
                    {result.unmatched > 0 ? ` · ${result.unmatched} unmatched` : ''}
                  </span>
                  {nextTier && result.ptt > 0 && (
                    <>
                      <span className="divider-v" />
                      <span>
                        距 {pttTierLabel(nextTier)} +{format3(Math.max(0, nextTier.min - result.rawPtt))}
                      </span>
                    </>
                  )}
                </div>
              </div>
            </div>
            <div className="progress-line">
              <i
                style={{
                  width: `${
                    result.theoreticalMax > 0
                      ? Math.min(100, (result.ptt / result.theoreticalMax) * 100)
                      : 0
                  }%`,
                }}
              />
            </div>
          </div>
          <div className="metric-card">
            <span className="metric-label">THEORETICAL MAX</span>
            <strong>{format3(result.theoreticalMax)}</strong>
            <small>Based on {result.catalogCount} catalog charts · C + 2.2</small>
          </div>
          <div className="metric-card">
            <span className="metric-label">B50 AVERAGE</span>
            <strong>{format3(result.b50Avg)}</strong>
            <small>{result.b50.length} / 50 records</small>
          </div>
          <div className="metric-card">
            <span className="metric-label">B10 AVERAGE</span>
            <strong>{format3(result.b10Avg)}</strong>
            <small>Top 10 performance</small>
          </div>
        </section>

        <section className="toolbar">
          <div className="tabs">
            <button className={tab === 'b50' ? 'selected' : ''} onClick={() => setTab('b50')}>
              BEST 50
            </button>
            <button className={tab === 'all' ? 'selected' : ''} onClick={() => setTab('all')}>
              ALL RECORDS
            </button>
            <button
              className={tab === 'analysis' ? 'selected' : ''}
              onClick={() => setTab('analysis')}
            >
              IMPROVEMENT
            </button>
          </div>
          <div className="filters">
            <button
              className="secondary refresh-btn"
              onClick={refreshAnXiaoLi}
              disabled={updatingConstants}
              title="从 GitHub 更新安小璃社区定数表"
            >
              <RefreshCw size={14} className={updatingConstants ? 'spin' : ''} />
              {updatingConstants ? '更新中...' : '更新安小璃定数'}
            </button>
            <label className="select-wrap">
              <SlidersHorizontal size={15} />
              <select value={source} onChange={(e) => setConst(e.target.value as ConstantSource)}>
                <option value="menglei">萌泪酱 v6（含 1.5.0b 粗估）</option>
                <option value="anxiaoli">安小璃（缺项回退官方等级）</option>
                <option value="official">官方等级（1.5.0b）</option>
              </select>
            </label>
          </div>
        </section>

        {tab === 'analysis' ? (
          <section className="panel">
            <div className="panel-head">
              <div>
                <h2>Potential improvement</h2>
                <p>单曲达到满分 + 通关（C + 2.2）时的最大理论提升空间。</p>
              </div>
            </div>
            {improvement.length ? (
              improvement.map((p, i) => (
                <div className="analysis-row" key={`${p.songId}:${p.difficulty}:${p.chartId}`}>
                  <b className="rank">{String(i + 1).padStart(2, '0')}</b>
                  <div className="song-info">
                    <b>{p.title}</b>
                    <small>
                      {p.artist} · {DIFFICULTY_LABEL[p.difficulty]} {formatConstant(p.constantValue)}
                    </small>
                  </div>
                  <div className="gain">+{format3(p.gain)}</div>
                  <div className="muted">
                    {format3(p.ptt)} → {format3(p.perfect)}
                  </div>
                </div>
              ))
            ) : (
              <Empty message="导入 savestate_ptt_v1.json 后即可查看每张谱面的理论提升空间。" />
            )}
          </section>
        ) : (
          <section className="panel">
            <div className="panel-head">
              <div>
                <h2>{tab === 'b50' ? 'Best 50 records' : 'All imported records'}</h2>
                <p>
                  按单曲潜力值降序排列 · 定数来源：{CONSTANT_SOURCE_LABEL[source]}（共{' '}
                  {result.catalogCount} 条）
                </p>
              </div>
              <div className="search">
                <Search size={16} />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search song / chartId"
                />
              </div>
            </div>
            <div className="filter-row">
              <button
                className={difficulty === 'all' ? 'chip on' : 'chip'}
                onClick={() => setDifficulty('all')}
              >
                All
              </button>
              {(['minimal', 'evolved', 'ultimate', 'forbidden'] as const).map((d) => (
                <button
                  key={d}
                  className={difficulty === d ? 'chip on' : 'chip'}
                  onClick={() => setDifficulty(d)}
                >
                  {DIFFICULTY_LABEL[d]}
                </button>
              ))}
            </div>
            {visible.length ? (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>TRACK</th>
                      <th>DIFF / LV</th>
                      <th>CONSTANT</th>
                      <th>SCORE / GRADE</th>
                      <th>PTT</th>
                      <th>CLEAR</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visible.map((p, i) => {
                      const grade = scoreGrade(p.score);
                      return (
                        <tr key={`${p.songId}:${p.difficulty}:${p.chartId}`}>
                          <td className="muted">{String(i + 1).padStart(2, '0')}</td>
                          <td>
                            <div className="track">
                              <div
                                className="cover"
                                style={{
                                  background: p.cover
                                    ? `url(${p.cover}) center/cover`
                                    : 'linear-gradient(135deg,#273451,#111827)',
                                }}
                              >
                                {!p.cover && 'IF'}
                              </div>
                              <div>
                                <b>{p.title}</b>
                                <small>{p.artist}</small>
                              </div>
                            </div>
                          </td>
                          <td>
                            <span
                              className="difficulty"
                              style={{
                                color: DIFFICULTY_COLOR[p.difficulty],
                                borderColor: `${DIFFICULTY_COLOR[p.difficulty]}55`,
                              }}
                            >
                              {DIFFICULTY_LABEL[p.difficulty]}
                              {p.officialLevel !== undefined ? ` ${p.officialLevel}` : ''}
                            </span>
                          </td>
                          <td>{formatConstant(p.constantValue)}</td>
                          <td className="score">
                            <span>{p.score.toLocaleString('en-US')}</span>
                            <span
                              className="grade-pill"
                              style={{ color: grade.color, borderColor: `${grade.color}55` }}
                            >
                              {grade.label}
                            </span>
                          </td>
                          <td className="ptt-cell" style={{ color: pttColor(p.ptt) }}>
                            {format3(p.ptt)}
                          </td>
                          <td>
                            <span
                              className={p.resolvedLamp === 2 ? 'clear-tag' : 'clear-tag failed'}
                            >
                              {p.resultClear !== undefined
                                ? COMPLETION_LABEL[p.resultClear] ??
                                  (p.resolvedLamp === 2 ? 'CLEAR' : 'DIVE')
                                : p.resolvedLamp === 2
                                  ? 'CLEARED'
                                  : 'PLAYED'}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty
                message={
                  result.rated.length
                    ? '当前筛选条件下没有匹配的成绩。'
                    : '点击右上角 Import save 或直接拖入原版存档 savestate_V6.sav（兼容 V3~V6）或 savestate_ptt_v1.json。路径：%USERPROFILE%\\AppData\\LocalLow\\lowiro\\infalsus\\<SteamID64>\\release\\'
                }
              />
            )}
          </section>
        )}

        <footer>
          <span>
            IN FALSUS WEB B50 <i>v0.5.0 · 1.5.0b</i>
          </span>
          <span>All calculations run client-side · No account · No upload</span>
        </footer>
      </section>
    </main>
  );
}

function Empty({ message }: { message: string }) {
  return (
    <div className="empty">
      <UploadCloud size={30} />
      <b>Nothing to display</b>
      <p>{message}</p>
    </div>
  );
}

export default App;
