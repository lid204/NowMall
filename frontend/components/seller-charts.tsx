"use client";

import { useId, useState, type PointerEvent } from "react";
import { fmtDate, fmtNumber, fmtPrice } from "../lib/format";
import { BoundedTableBody, Table, TD, TH } from "./ui";

const WIDTH = 720;
const BLUE = "fill-[#2a78d6] dark:fill-[#3987e5]";
const BLUE_STROKE = "stroke-[#2a78d6] dark:stroke-[#3987e5]";
const ORANGE = "fill-[#eb6834] dark:fill-[#d95926]";
const GRID = "stroke-zinc-200 dark:stroke-zinc-800";
const AXIS_TEXT = "fill-zinc-500 dark:fill-zinc-400";

function safeMax(values: number[]): number {
  return Math.max(1, ...values.map((value) => (Number.isFinite(value) ? value : 0)));
}

function compact(value: number): string {
  return new Intl.NumberFormat("vi-VN", { notation: "compact", maximumFractionDigits: 1 }).format(value);
}

function ChartTooltip({
  x,
  y,
  label,
  value,
  align = "middle",
}: {
  x: number;
  y: number;
  label: string;
  value: string;
  align?: "start" | "middle" | "end";
}) {
  const tooltipWidth = 156;
  const tooltipX = Math.min(Math.max(x - tooltipWidth / 2, 4), WIDTH - tooltipWidth - 4);
  const tooltipY = Math.max(y - 58, 4);
  return (
    <g pointerEvents="none" role="presentation">
      <rect x={tooltipX} y={tooltipY} width={tooltipWidth} height={45} rx="7" className="fill-zinc-900 dark:fill-zinc-100" />
      <text x={tooltipX + 10} y={tooltipY + 17} className="fill-zinc-300 text-[10px] dark:fill-zinc-600">
        {label}
      </text>
      <text
        x={align === "start" ? tooltipX + 10 : align === "end" ? tooltipX + tooltipWidth - 10 : tooltipX + tooltipWidth / 2}
        y={tooltipY + 34}
        textAnchor={align}
        className="fill-white text-[12px] font-semibold dark:fill-zinc-900"
      >
        {value}
      </text>
    </g>
  );
}

export function DailyOrderChart({ data }: { data: { date: string; orders: number }[] }) {
  const [active, setActive] = useState<number | null>(null);
  const height = 270;
  const plot = { left: 46, right: 18, top: 22, bottom: 42 };
  const plotWidth = WIDTH - plot.left - plot.right;
  const plotHeight = height - plot.top - plot.bottom;
  const max = safeMax(data.map((row) => row.orders));
  const slot = plotWidth / Math.max(data.length, 1);
  const barWidth = Math.min(24, Math.max(12, slot - 8));
  const ticks = [0, Math.ceil(max / 2), max];

  return (
    <div className="space-y-4">
      <div className="overflow-x-auto">
        <svg viewBox={`0 0 ${WIDTH} ${height}`} className="min-w-[600px]" role="img" aria-label="Biểu đồ số lượng đơn theo ngày trong 7 ngày gần nhất">
          {ticks.map((tick) => {
            const y = plot.top + plotHeight - (tick / max) * plotHeight;
            return (
              <g key={tick}>
                <line x1={plot.left} x2={WIDTH - plot.right} y1={y} y2={y} className={GRID} strokeWidth="1" />
                <text x={plot.left - 9} y={y + 4} textAnchor="end" className={`${AXIS_TEXT} text-[10px] tabular-nums`}>
                  {tick}
                </text>
              </g>
            );
          })}
          {data.map((row, index) => {
            const x = plot.left + index * slot + (slot - barWidth) / 2;
            const barHeight = (row.orders / max) * plotHeight;
            const y = plot.top + plotHeight - barHeight;
            return (
              <g key={row.date}>
                <rect
                  x={x - 5}
                  y={plot.top}
                  width={barWidth + 10}
                  height={plotHeight}
                  fill="transparent"
                  tabIndex={0}
                  role="graphics-symbol"
                  aria-label={`${fmtDate(row.date)}: ${fmtNumber(row.orders)} đơn`}
                  onPointerEnter={() => setActive(index)}
                  onPointerLeave={() => setActive(null)}
                  onFocus={() => setActive(index)}
                  onBlur={() => setActive(null)}
                  className="cursor-default outline-none"
                />
                {barHeight > 0 && <path d={`M ${x} ${plot.top + plotHeight} V ${y + 4} Q ${x} ${y} ${x + 4} ${y} H ${x + barWidth - 4} Q ${x + barWidth} ${y} ${x + barWidth} ${y + 4} V ${plot.top + plotHeight} Z`} className={`${BLUE} pointer-events-none`} />}
                <text x={x + barWidth / 2} y={height - 18} textAnchor="middle" className={`${AXIS_TEXT} text-[10px]`}>
                  {new Date(row.date).toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit" })}
                </text>
              </g>
            );
          })}
          {active != null && data[active] != null && (() => {
            const row = data[active];
            const x = plot.left + active * slot + slot / 2;
            const y = plot.top + plotHeight - (row.orders / max) * plotHeight;
            return <ChartTooltip x={x} y={y} label={fmtDate(row.date)} value={`${fmtNumber(row.orders)} đơn`} />;
          })()}
        </svg>
      </div>
      <Table>
        <thead><tr><TH>Ngày</TH><TH className="text-right">Số đơn</TH></tr></thead>
        <BoundedTableBody colSpan={2}>{data.map((row) => <tr key={row.date}><TD>{fmtDate(row.date)}</TD><TD className="text-right tabular-nums">{fmtNumber(row.orders)}</TD></tr>)}</BoundedTableBody>
      </Table>
    </div>
  );
}

export function StatusBarChart({ data }: { data: { status: string; label: string; orders: number }[] }) {
  const [active, setActive] = useState<number | null>(null);
  const rowHeight = 36;
  const plotLeft = 150;
  const plotRight = 52;
  const height = data.length * rowHeight + 24;
  const max = safeMax(data.map((row) => row.orders));
  const plotWidth = WIDTH - plotLeft - plotRight;

  return (
    <div className="space-y-4">
      <div className="overflow-x-auto">
        <svg viewBox={`0 0 ${WIDTH} ${height}`} className="min-w-[600px]" role="img" aria-label="Biểu đồ phân bổ trạng thái đơn hàng">
          {data.map((row, index) => {
            const y = 12 + index * rowHeight;
            const width = (row.orders / max) * plotWidth;
            return (
              <g key={row.status}>
                <text x={plotLeft - 12} y={y + 16} textAnchor="end" className={`${AXIS_TEXT} text-[11px]`}>{row.label}</text>
                <rect x={plotLeft} y={y} width={plotWidth} height="20" rx="4" className="fill-zinc-100 dark:fill-zinc-900" />
                {width > 0 && <path d={`M ${plotLeft} ${y} H ${plotLeft + Math.max(width - 4, 0)} Q ${plotLeft + width} ${y} ${plotLeft + width} ${y + 4} V ${y + 16} Q ${plotLeft + width} ${y + 20} ${plotLeft + Math.max(width - 4, 0)} ${y + 20} H ${plotLeft} Z`} className={`${BLUE} pointer-events-none`} />}
                <rect
                  x={plotLeft}
                  y={y - 2}
                  width={plotWidth}
                  height="24"
                  fill="transparent"
                  tabIndex={0}
                  role="graphics-symbol"
                  aria-label={`${row.label}: ${fmtNumber(row.orders)} đơn`}
                  onPointerEnter={() => setActive(index)}
                  onPointerLeave={() => setActive(null)}
                  onFocus={() => setActive(index)}
                  onBlur={() => setActive(null)}
                  className="cursor-default outline-none"
                />
                <text x={WIDTH - 10} y={y + 16} textAnchor="end" className={`${AXIS_TEXT} text-[11px] font-medium tabular-nums`}>{fmtNumber(row.orders)}</text>
              </g>
            );
          })}
          {active != null && data[active] != null && <ChartTooltip x={plotLeft + (data[active].orders / max) * plotWidth} y={12 + active * rowHeight} label={data[active].label} value={`${fmtNumber(data[active].orders)} đơn`} />}
        </svg>
      </div>
      <Table>
        <thead><tr><TH>Trạng thái</TH><TH className="text-right">Số đơn</TH></tr></thead>
        <BoundedTableBody colSpan={2}>{data.map((row) => <tr key={row.status}><TD>{row.label}</TD><TD className="text-right tabular-nums">{fmtNumber(row.orders)}</TD></tr>)}</BoundedTableBody>
      </Table>
    </div>
  );
}

export function RevenueLineChart({ data }: { data: { date: string; netRevenue: string }[] }) {
  const chartId = useId().replaceAll(":", "");
  const [active, setActive] = useState<number | null>(null);
  const height = 300;
  const plot = { left: 70, right: 20, top: 24, bottom: 44 };
  const plotWidth = WIDTH - plot.left - plot.right;
  const plotHeight = height - plot.top - plot.bottom;
  const values = data.map((row) => Number(row.netRevenue) || 0);
  const max = safeMax(values);
  const xAt = (index: number) => data.length <= 1 ? plot.left + plotWidth / 2 : plot.left + (index / (data.length - 1)) * plotWidth;
  const yAt = (value: number) => plot.top + plotHeight - (value / max) * plotHeight;
  const points = data.map((row, index) => `${xAt(index)},${yAt(Number(row.netRevenue) || 0)}`).join(" ");
  const areaPoints = data.length === 0 ? "" : `${plot.left},${plot.top + plotHeight} ${points} ${xAt(data.length - 1)},${plot.top + plotHeight}`;
  const tickValues = [0, max / 2, max];
  const labelEvery = data.length <= 8 ? 1 : Math.ceil(data.length / 6);

  const onPointerMove = (event: PointerEvent<SVGSVGElement>) => {
    if (data.length === 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const localX = ((event.clientX - rect.left) / rect.width) * WIDTH;
    const ratio = Math.min(1, Math.max(0, (localX - plot.left) / plotWidth));
    setActive(Math.round(ratio * Math.max(data.length - 1, 0)));
  };

  return (
    <div className="space-y-4">
      <div className="overflow-x-auto">
        <svg viewBox={`0 0 ${WIDTH} ${height}`} className="min-w-[600px]" role="img" aria-labelledby={`${chartId}-title`} onPointerMove={onPointerMove} onPointerLeave={() => setActive(null)}>
          <title id={`${chartId}-title`}>Doanh thu thực nhận theo ngày</title>
          {tickValues.map((tick, index) => {
            const y = yAt(tick);
            return <g key={index}><line x1={plot.left} x2={WIDTH - plot.right} y1={y} y2={y} className={GRID} strokeWidth="1" /><text x={plot.left - 9} y={y + 4} textAnchor="end" className={`${AXIS_TEXT} text-[10px] tabular-nums`}>{compact(tick)}</text></g>;
          })}
          {data.length > 0 && <>
            <polygon points={areaPoints} className="fill-[#2a78d6]/10 dark:fill-[#3987e5]/10" />
            <polyline points={points} fill="none" className={BLUE_STROKE} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </>}
          {data.map((row, index) => {
            const x = xAt(index);
            const y = yAt(Number(row.netRevenue) || 0);
            const showLabel = index % labelEvery === 0 || index === data.length - 1;
            return <g key={row.date}>
              <circle cx={x} cy={y} r="12" fill="transparent" tabIndex={0} role="graphics-symbol" aria-label={`${fmtDate(row.date)}: ${fmtPrice(row.netRevenue)}`} onFocus={() => setActive(index)} onBlur={() => setActive(null)} className="cursor-default outline-none" />
              <circle cx={x} cy={y} r="4" className={`${BLUE} pointer-events-none stroke-white dark:stroke-zinc-950`} strokeWidth="2" />
              {showLabel && <text x={x} y={height - 18} textAnchor="middle" className={`${AXIS_TEXT} text-[9px]`}>{new Date(row.date).toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit" })}</text>}
            </g>;
          })}
          {active != null && data[active] != null && <>
            <line x1={xAt(active)} x2={xAt(active)} y1={plot.top} y2={plot.top + plotHeight} className="stroke-zinc-400 dark:stroke-zinc-600" strokeWidth="1" />
            <ChartTooltip x={xAt(active)} y={yAt(Number(data[active].netRevenue) || 0)} label={fmtDate(data[active].date)} value={fmtPrice(data[active].netRevenue)} />
          </>}
        </svg>
      </div>
      <Table>
        <thead><tr><TH>Ngày</TH><TH className="text-right">Doanh thu thực nhận</TH></tr></thead>
        <BoundedTableBody colSpan={2}>{data.map((row) => <tr key={row.date}><TD>{fmtDate(row.date)}</TD><TD className="text-right tabular-nums">{fmtPrice(row.netRevenue)}</TD></tr>)}</BoundedTableBody>
      </Table>
    </div>
  );
}

export function ProductRevenueChart({ data }: { data: { productId: string; productName: string; quantitySold: number; revenue: string }[] }) {
  const [active, setActive] = useState<number | null>(null);
  const rowHeight = 42;
  const plotLeft = 230;
  const plotRight = 78;
  const height = Math.max(90, data.length * rowHeight + 24);
  const max = safeMax(data.map((row) => Number(row.revenue) || 0));
  const plotWidth = WIDTH - plotLeft - plotRight;

  return (
    <div className="space-y-4">
      <div className="overflow-x-auto">
        <svg viewBox={`0 0 ${WIDTH} ${height}`} className="min-w-[600px]" role="img" aria-label="Biểu đồ top 5 sản phẩm theo doanh thu">
          {data.map((row, index) => {
            const y = 12 + index * rowHeight;
            const value = Number(row.revenue) || 0;
            const width = (value / max) * plotWidth;
            const label = row.productName.length > 28 ? `${row.productName.slice(0, 27)}…` : row.productName;
            return <g key={row.productId}>
              <text x={plotLeft - 12} y={y + 16} textAnchor="end" className={`${AXIS_TEXT} text-[11px]`}><title>{row.productName}</title>{label}</text>
              <rect x={plotLeft} y={y} width={plotWidth} height="20" rx="4" className="fill-zinc-100 dark:fill-zinc-900" />
              {width > 0 && <path d={`M ${plotLeft} ${y} H ${plotLeft + Math.max(width - 4, 0)} Q ${plotLeft + width} ${y} ${plotLeft + width} ${y + 4} V ${y + 16} Q ${plotLeft + width} ${y + 20} ${plotLeft + Math.max(width - 4, 0)} ${y + 20} H ${plotLeft} Z`} className={`${ORANGE} pointer-events-none`} />}
              <rect x={plotLeft} y={y - 2} width={plotWidth} height="24" fill="transparent" tabIndex={0} role="graphics-symbol" aria-label={`${row.productName}: ${fmtPrice(row.revenue)}, ${fmtNumber(row.quantitySold)} sản phẩm`} onPointerEnter={() => setActive(index)} onPointerLeave={() => setActive(null)} onFocus={() => setActive(index)} onBlur={() => setActive(null)} className="cursor-default outline-none" />
              <text x={WIDTH - 10} y={y + 16} textAnchor="end" className={`${AXIS_TEXT} text-[10px] font-medium tabular-nums`}>{compact(value)}</text>
            </g>;
          })}
          {active != null && data[active] != null && <ChartTooltip x={plotLeft + (Number(data[active].revenue) / max) * plotWidth} y={12 + active * rowHeight} label={data[active].productName} value={fmtPrice(data[active].revenue)} />}
        </svg>
      </div>
      <Table>
        <thead><tr><TH>Sản phẩm</TH><TH className="text-right">Đã bán</TH><TH className="text-right">Doanh thu</TH></tr></thead>
        <BoundedTableBody colSpan={3}>{data.map((row) => <tr key={row.productId}><TD className="font-medium">{row.productName}</TD><TD className="text-right tabular-nums">{fmtNumber(row.quantitySold)}</TD><TD className="text-right tabular-nums">{fmtPrice(row.revenue)}</TD></tr>)}</BoundedTableBody>
      </Table>
    </div>
  );
}
