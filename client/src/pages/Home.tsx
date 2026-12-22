import { useEffect, useMemo, useState } from "react";
import { Area, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { CloudRain, Database, Gauge, Info, Layers3, RefreshCw, Waves } from "lucide-react";
import { INDIVIDUAL_STORAGE_DATA, RainfallPoint, RAINFALL_DATA, StorageSnapshot } from "@/lib/waterData";

type ChartPoint = { date: string; timestamp: number; storage: number | null; rain: number; storageDate: string | null; storageValue: number | null };
const fmt = (value: number | null | undefined, digits = 1) => value == null || Number.isNaN(value) ? "—" : value.toLocaleString("zh-HK", { maximumFractionDigits: digits, minimumFractionDigits: digits });
const dateLabel = (date: string) => date.replace(/-/g, "/");
const dateTimestamp = (date: string) => Date.parse(`${date}T00:00:00Z`);
const timestampDate = (timestamp: number) => new Date(timestamp).toISOString().slice(0, 10);

export default function Home() {
  const [snapshots, setSnapshots] = useState<StorageSnapshot[]>([]);
  const [rainfall, setRainfall] = useState<RainfallPoint[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState("__all__");
  const [fromIndex, setFromIndex] = useState(0);
  const [toIndex, setToIndex] = useState(0);
  const [showRain, setShowRain] = useState(true);
  const [showStorage, setShowStorage] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = () => {
    setLoading(true);
    setError(null);
    const cacheBust = Date.now();
    const fetchFresh = (url: string) => fetch(`${url}?refresh=${cacheBust}`, { cache: "no-store" }).then(response => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.json();
    });

    Promise.all([fetchFresh(INDIVIDUAL_STORAGE_DATA), fetchFresh(RAINFALL_DATA)])
      .then(([s, r]) => {
        setSnapshots(s);
        setRainfall(r);
        setFromIndex(0);
        setToIndex(Math.max(0, s.length - 1));
      })
      .catch(() => setError("資料更新失敗，請稍後再試。"))
      .finally(() => setLoading(false));
  };
  useEffect(load, []);

  const dates = useMemo(() => snapshots.map(s => s.date), [snapshots]);
  const fromDate = dates[fromIndex] ?? "2019-01-16";
  const toDate = dates[toIndex] ?? dates.at(-1) ?? "2026-12-16";
  const names = useMemo(() => { const set = new Set<string>(); snapshots.forEach(s => s.rows.forEach(r => set.add(r.name))); return [...set]; }, [snapshots]);
  const selectedLabel = selected === "__all__" ? "所有水塘總計" : selected;
  const filteredRain = useMemo(() => rainfall.filter(r => r.date >= fromDate && r.date <= toDate), [rainfall, fromDate, toDate]);
  const chartData = useMemo<ChartPoint[]>(() => {
    const byDate = new Map(snapshots.map(s => [s.date, s.rows]));
    const rainByDate = new Map(filteredRain.map(r => [r.date, r.rain]));
    const chartDates = [...new Set([
      ...filteredRain.map(r => r.date),
      ...dates.filter(date => date >= fromDate && date <= toDate),
    ])].sort();
    let latestStorageIndex = -1;
    return chartDates.map(date => {
      while (latestStorageIndex + 1 < dates.length && dates[latestStorageIndex + 1] <= date) latestStorageIndex += 1;
      const rows = byDate.get(date) ?? [];
      const value = selected === "__all__" ? rows.reduce((sum, x) => sum + x.storage, 0) : rows.find(x => x.name === selected)?.storage ?? null;
      const latestRows = latestStorageIndex >= 0 ? byDate.get(dates[latestStorageIndex]) ?? [] : [];
      const latestValue = selected === "__all__" ? latestRows.reduce((sum, x) => sum + x.storage, 0) : latestRows.find(x => x.name === selected)?.storage ?? null;
      return { date, timestamp: dateTimestamp(date), storage: rows.length ? value : null, rain: rainByDate.get(date) ?? 0, storageDate: latestStorageIndex >= 0 ? dates[latestStorageIndex] : null, storageValue: latestValue };
    });
  }, [dates, filteredRain, fromDate, selected, snapshots, toDate]);
  const storageValues = chartData.map(d => d.storage).filter((v): v is number => v != null);
  const current = storageValues.at(-1) ?? null, high = storageValues.length ? Math.max(...storageValues) : null, low = storageValues.length ? Math.min(...storageValues) : null;
  const change = storageValues.length > 1 ? storageValues.at(-1)! - storageValues[0] : null;
  const rainfallTotal = filteredRain.reduce((sum, x) => sum + x.rain, 0);
  const dataVersion = (dates.at(-1) ?? "—").replace(/-/g, ".");

  const setRange = (side: "from" | "to", value: number) => { if (side === "from") setFromIndex(Math.min(value, toIndex)); else setToIndex(Math.max(value, fromIndex)); };
  return <main className="app-shell">
    <header className="masthead"><div className="eyebrow"><span className="dot" />香港水文資料庫　/　檔案索引 02</div><div className="masthead-row"><div><h1>水塘存水量 <em>×</em> 降雨量</h1><p className="lede">把香港的水，放回時間裡看。</p></div><div className="date-stamp"><span>資料版本</span><strong>{dataVersion}</strong><small>WATER / RAIN / HK</small></div></div></header>
    <section className="content-grid"><div className="main-column"><div className="chart-heading"><div><div className="section-kicker">BI-WEEKLY STORAGE / DAILY RAINFALL</div><h2>{selectedLabel}</h2></div><button className="refresh" onClick={load} disabled={loading}><RefreshCw size={14} className={loading?"spin":""}/> {loading?"更新中":"刷新資料"}</button></div>{error && <div className="load-error" role="alert">{error}</div>}<div className="chart-card"><div className="chart-meta"><button className={showStorage?"legend-row":"legend-row off"} onClick={() => setShowStorage(!showStorage)}><i className="swatch water"/>存水量 <b>雙週</b></button><button className={showRain?"legend-row":"legend-row off"} onClick={() => setShowRain(!showRain)}><i className="swatch rain"/>雨量 <b>每日</b></button></div><div className="chart-wrap">{loading ? <div className="empty"><RefreshCw className="spin"/>正在讀取官方資料…</div> : <ResponsiveContainer width="100%" height="100%"><ComposedChart data={chartData} margin={{top:12,right:20,left:0,bottom:4}}><CartesianGrid strokeDasharray="2 5" vertical={false} stroke="#dfe7e7"/><XAxis dataKey="timestamp" type="number" scale="time" domain={["dataMin","dataMax"]} tickLine={false} axisLine={false} minTickGap={48} tick={{fill:"#6e8187",fontSize:11}} tickFormatter={value => dateLabel(timestampDate(value))}/><YAxis yAxisId="storage" tickLine={false} axisLine={false} tick={{fill:"#6e8187",fontSize:11}} width={46} tickFormatter={v => `${v}`}/><YAxis yAxisId="rain" orientation="right" tickLine={false} axisLine={false} tick={{fill:"#6e8187",fontSize:11}} width={46} tickFormatter={v => `${v}`}/><Tooltip content={<ChartTooltip/>}/>{showStorage && <Area isAnimationActive={false} yAxisId="storage" type="monotone" dataKey="storage" stroke="#35A7A0" fill="#35A7A0" fillOpacity={0.10} strokeWidth={2.5} dot={false} connectNulls/>}{showRain && <Line isAnimationActive={false} yAxisId="rain" type="monotone" dataKey="rain" stroke="#E77A52" strokeWidth={1.5} dot={false} connectNulls/>}</ComposedChart></ResponsiveContainer>}</div><div className="axis-note"><span>存水量・百萬立方米</span><span>每日降雨量・毫米</span></div></div><section className="control-rail"><div className="rail-label"><Layers3 size={16} />探索條件</div><div className="control-group reservoir-picker"><label>水塘選擇</label><select value={selected} onChange={e => setSelected(e.target.value)}><option value="__all__">所有水塘總計</option>{names.map(name => <option key={name} value={name}>{name}</option>)}</select></div><div className="control-group timeline-control"><label>時間範圍 <strong>{fromDate} → {toDate}</strong></label><div className="range-wrap"><span className="range-line"/><input aria-label="開始日期" type="range" min="0" max={Math.max(0, dates.length - 1)} value={fromIndex} onChange={e => setRange("from", Number(e.target.value))}/><input aria-label="結束日期" type="range" min="0" max={Math.max(0, dates.length - 1)} value={toIndex} onChange={e => setRange("to", Number(e.target.value))}/></div><div className="range-caption"><span>{dates[0] ?? "—"}</span><span>拖曳兩端選擇起訖日期</span><span>{dates.at(-1) ?? "—"}</span></div></div></section><div className="stats"><Stat icon={<Gauge/>} label="目前值" value={current == null ? "—" : `${fmt(current)} 百萬立方米`} note="選定水塘・最後可用值"/><Stat icon={<Waves/>} label="期間最高" value={high == null ? "—" : `${fmt(high)} 百萬立方米`} note="選定期間"/><Stat icon={<Database/>} label="期間最低" value={low == null ? "—" : `${fmt(low)} 百萬立方米`} note="選定期間"/><Stat icon={<CloudRain/>} label="期間雨量" value={`${fmt(rainfallTotal)} 毫米`} note="天文台每日雨量合計"/></div></div></section>
    <footer><span><Info size={13}/> 存水量與雨量均來自指定 DATA.GOV.HK 資料集；水塘序列按雙週日期，雨量保留每日數值。</span><span>香港水務署・香港天文台</span></footer>
  </main>;
}
function ChartTooltip({active, payload}:{active?:boolean;payload?:Array<{payload?:ChartPoint}>}) {
  const point = payload?.[0]?.payload;
  if (!active || !point) return null;
  return <div style={{background:"#fff",border:"1px solid #dbe6e5",borderRadius:8,boxShadow:"0 8px 30px #123b5d18",padding:"10px 12px",fontSize:12}}>
    <strong style={{display:"block",color:"#123b5d",marginBottom:6}}>日期 {dateLabel(point.date)}</strong>
    <div style={{color:"#E77A52",marginBottom:4}}>每日雨量：{fmt(point.rain)} 毫米</div>
    {point.storageValue != null && <div style={{color:"#238f89"}}>存水量：{fmt(point.storageValue)} 百萬立方米<br/><small style={{color:"#8aa0a4"}}>最近水塘資料：{dateLabel(point.storageDate ?? "")}</small></div>}
  </div>;
}
function Stat({icon,label,value,note}:{icon:React.ReactNode;label:string;value:string;note:string}) { return <div className="stat"><div className="stat-top">{icon}<span>{label}</span></div><strong>{value}</strong><small>{note}</small></div>; }
