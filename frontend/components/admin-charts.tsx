"use client";

import { useId, useState, type PointerEvent } from "react";
import { fmtDate, fmtNumber, fmtPrice } from "../lib/format";
import { BoundedTableBody, Table, TD, TH } from "./ui";

const WIDTH = 720;
const BLUE_FILL = "fill-[#2a78d6] dark:fill-[#3987e5]";
const BLUE_STROKE = "stroke-[#2a78d6] dark:stroke-[#3987e5]";
const ORANGE_FILL = "fill-[#eb6834] dark:fill-[#d95926]";
const ORANGE_STROKE = "stroke-[#eb6834] dark:stroke-[#d95926]";
const GRID = "stroke-zinc-200 dark:stroke-zinc-800";
const AXIS_TEXT = "fill-zinc-500 dark:fill-zinc-400";

function safeMax(values: number[]): number {
  return Math.max(1, ...values.map((value) => (Number.isFinite(value) ? value : 0)));
}

function compact(value: number): string {
  return new Intl.NumberFormat("vi-VN", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(value);
}

function ChartTooltip({
  x,
  y,
  label,
  value,
}: {
  x: number;
  y: number;
  label: string;
  value: string;
}) {
  const width = 176;
  const left = Math.min(Math.max(x - width / 2, 4), WIDTH - width - 4);
  const top = Math.max(y - 58, 4);
  return (
    <g pointerEvents="none" role="presentation">
      <rect x={left} y={top} width={width} height={45} rx="7" className="fill-zinc-900 dark:fill-zinc-100" />
      <text x={left + 10} y={top + 17} className="fill-zinc-300 text-[10px] dark:fill-zinc-600">
        {label}
      </text>
      <text x={left + width / 2} y={top + 34} textAnchor="middle" className="fill-white text-xs font-semibold dark:fill-zinc-900">
        {value}
      </text>
    </g>
  );
}

function shortDate(value: string, labelEvery: number, index: number, total: number): string | null {
  if (index % labelEvery !== 0 && index !== total - 1) return null;
  return new Date(value).toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit" });
}

export function AdminCommerceTrendChart({
  data,
}: {
  data: { date: string; gmv: string; orders: number }[];
}) {
  const titleId = useId().replaceAll(":", "");
  const [active, setActive] = useState<number | null>(null);
  const height = 430;
  const plot = { left: 66, right: 20, top: 28, bottom: 42 };
  const plotWidth = WIDTH - plot.left - plot.right;
  const panelHeight = 150;
  const gap = 34;
  const values = data.map((row) => Number(row.gmv) || 0);
  const orderValues = data.map((row) => row.orders);
  const maxGmv = safeMax(values);
  const maxOrders = safeMax(orderValues);
  const xAt = (index: number) =>
    data.length <= 1
      ? plot.left + plotWidth / 2
      : plot.left + (index / (data.length - 1)) * plotWidth;
  const gmvY = (value: number) => plot.top + panelHeight - (value / maxGmv) * panelHeight;
  const ordersY = (value: number) =>
    plot.top + panelHeight + gap + panelHeight - (value / maxOrders) * panelHeight;
  const points = data.map((row, index) => `${xAt(index)},${gmvY(Number(row.gmv) || 0)}`).join(" ");
  const areaPoints =
    data.length === 0
      ? ""
      : `${plot.left},${plot.top + panelHeight} ${points} ${xAt(data.length - 1)},${plot.top + panelHeight}`;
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
        <svg
          viewBox={`0 0 ${WIDTH} ${height}`}
          className="min-w-[600px]"
          role="img"
          aria-labelledby={`${titleId}-title`}
          onPointerMove={onPointerMove}
          onPointerLeave={() => setActive(null)}
        >
          <title id={`${titleId}-title`}>Xu hướng GMV và số lượng đơn hợp lệ theo ngày</title>
          <text x={plot.left} y={16} className={`${AXIS_TEXT} text-[11px] font-semibold`}>
            GMV (₫)
          </text>
          {[0, maxGmv / 2, maxGmv].map((tick, index) => {
            const y = gmvY(tick);
            return (
              <g key={`gmv-tick-${index}`}>
                <line x1={plot.left} x2={WIDTH - plot.right} y1={y} y2={y} className={GRID} strokeWidth="1" />
                <text x={plot.left - 8} y={y + 4} textAnchor="end" className={`${AXIS_TEXT} text-[10px] tabular-nums`}>
                  {compact(tick)}
                </text>
              </g>
            );
          })}
          {data.length > 0 && (
            <>
              <polygon points={areaPoints} className="fill-[#2a78d6]/10 dark:fill-[#3987e5]/10" />
              <polyline points={points} fill="none" className={BLUE_STROKE} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              {data.map((row, index) => (
                <circle key={`gmv-${row.date}`} cx={xAt(index)} cy={gmvY(Number(row.gmv) || 0)} r="4" className={`${BLUE_FILL} pointer-events-none stroke-white dark:stroke-zinc-950`} strokeWidth="2" />
              ))}
            </>
          )}

          <text x={plot.left} y={plot.top + panelHeight + 22} className={`${AXIS_TEXT} text-[11px] font-semibold`}>
            Đơn hợp lệ
          </text>
          {[0, Math.ceil(maxOrders / 2), maxOrders].map((tick, index) => {
            const y = ordersY(tick);
            return (
              <g key={`orders-tick-${index}`}>
                <line x1={plot.left} x2={WIDTH - plot.right} y1={y} y2={y} className={GRID} strokeWidth="1" />
                <text x={plot.left - 8} y={y + 4} textAnchor="end" className={`${AXIS_TEXT} text-[10px] tabular-nums`}>
                  {tick}
                </text>
              </g>
            );
          })}
          {data.map((row, index) => {
            const slot = plotWidth / Math.max(data.length, 1);
            const barWidth = Math.min(16, Math.max(6, slot - 4));
            const x = xAt(index) - barWidth / 2;
            const barHeight = (row.orders / maxOrders) * panelHeight;
            const y = ordersY(row.orders);
            const label = shortDate(row.date, labelEvery, index, data.length);
            return (
              <g key={`orders-${row.date}`}>
                {barHeight > 0 && (
                  <path
                    d={`M ${x} ${ordersY(0)} V ${y + 3} Q ${x} ${y} ${x + 3} ${y} H ${x + barWidth - 3} Q ${x + barWidth} ${y} ${x + barWidth} ${y + 3} V ${ordersY(0)} Z`}
                    className={`${ORANGE_FILL} pointer-events-none`}
                  />
                )}
                {label != null && (
                  <text x={xAt(index)} y={height - 16} textAnchor="middle" className={`${AXIS_TEXT} text-[9px]`}>
                    {label}
                  </text>
                )}
                <circle
                  cx={xAt(index)}
                  cy={gmvY(Number(row.gmv) || 0)}
                  r="12"
                  fill="transparent"
                  tabIndex={0}
                  role="graphics-symbol"
                  aria-label={`${fmtDate(row.date)}: GMV ${fmtPrice(row.gmv)}, ${fmtNumber(row.orders)} đơn`}
                  onFocus={() => setActive(index)}
                  onBlur={() => setActive(null)}
                  className="cursor-default outline-none"
                />
                <circle
                  cx={xAt(index)}
                  cy={ordersY(row.orders)}
                  r="12"
                  fill="transparent"
                  tabIndex={0}
                  role="graphics-symbol"
                  aria-label={`${fmtDate(row.date)}: ${fmtNumber(row.orders)} đơn`}
                  onFocus={() => setActive(index)}
                  onBlur={() => setActive(null)}
                  className="cursor-default outline-none"
                />
              </g>
            );
          })}
          {active != null && data[active] != null && (
            <>
              <line x1={xAt(active)} x2={xAt(active)} y1={plot.top} y2={plot.top + panelHeight} className="stroke-zinc-400 dark:stroke-zinc-600" strokeWidth="1" />
              <ChartTooltip
                x={xAt(active)}
                y={gmvY(Number(data[active].gmv) || 0)}
                label={fmtDate(data[active].date)}
                value={`${fmtPrice(data[active].gmv)} · ${fmtNumber(data[active].orders)} đơn`}
              />
            </>
          )}
        </svg>
      </div>
      <Table>
        <thead>
          <tr>
            <TH>Ngày</TH>
            <TH className="text-right">GMV</TH>
            <TH className="text-right">Đơn hợp lệ</TH>
          </tr>
        </thead>
        <BoundedTableBody colSpan={3}>
          {data.map((row) => (
            <tr key={row.date}>
              <TD>{fmtDate(row.date)}</TD>
              <TD className="text-right tabular-nums">{fmtPrice(row.gmv)}</TD>
              <TD className="text-right tabular-nums">{fmtNumber(row.orders)}</TD>
            </tr>
          ))}
        </BoundedTableBody>
      </Table>
    </div>
  );
}

export function AdminCashflowChart({
  data,
}: {
  data: { date: string; gmv: string; platformFee: string; completedWithdrawals: string }[];
}) {
  const titleId = useId().replaceAll(":", "");
  const [active, setActive] = useState<number | null>(null);
  const height = 560;
  const plot = { left: 76, right: 20, top: 28, bottom: 42 };
  const plotWidth = WIDTH - plot.left - plot.right;
  const panelHeight = 130;
  const gap = 34;
  const series = [
    { key: "gmv" as const, label: "GMV thanh toán thành công", fill: BLUE_FILL, stroke: BLUE_STROKE },
    { key: "platformFee" as const, label: "Phí sàn", fill: ORANGE_FILL, stroke: ORANGE_STROKE },
    { key: "completedWithdrawals" as const, label: "Rút tiền hoàn tất", fill: "fill-[#9333ea] dark:fill-[#a55bf0]", stroke: "stroke-[#9333ea] dark:stroke-[#a55bf0]" },
  ];
  const maxima = series.map((item) =>
    safeMax(data.map((row) => Number(row[item.key]) || 0)),
  );
  const xAt = (index: number) =>
    data.length <= 1
      ? plot.left + plotWidth / 2
      : plot.left + (index / (data.length - 1)) * plotWidth;
  const yAt = (value: number, panel: number, max: number) =>
    plot.top + panel * (panelHeight + gap) + panelHeight - (value / max) * panelHeight;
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
        <svg
          viewBox={`0 0 ${WIDTH} ${height}`}
          className="min-w-[600px]"
          role="img"
          aria-labelledby={`${titleId}-title`}
          onPointerMove={onPointerMove}
          onPointerLeave={() => setActive(null)}
        >
          <title id={`${titleId}-title`}>Dòng tiền theo ngày: GMV, phí sàn và rút tiền hoàn tất</title>
          {series.map((item, panel) => {
            const max = maxima[panel];
            const points = data.map((row, index) => `${xAt(index)},${yAt(Number(row[item.key]) || 0, panel, max)}`).join(" ");
            const panelTop = plot.top + panel * (panelHeight + gap);
            return (
              <g key={item.key}>
                <text x={plot.left} y={panelTop - 8} className={`${AXIS_TEXT} text-[11px] font-semibold`}>
                  {item.label}
                </text>
                {[0, max / 2, max].map((tick, index) => {
                  const y = yAt(tick, panel, max);
                  return (
                    <g key={`${item.key}-tick-${index}`}>
                      <line x1={plot.left} x2={WIDTH - plot.right} y1={y} y2={y} className={GRID} strokeWidth="1" />
                      <text x={plot.left - 8} y={y + 4} textAnchor="end" className={`${AXIS_TEXT} text-[10px] tabular-nums`}>
                        {compact(tick)}
                      </text>
                    </g>
                  );
                })}
                {data.length > 0 && (
                  <polyline
                    points={points}
                    fill="none"
                    className={item.stroke}
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                )}
                {data.map((row, index) => {
                  const label = shortDate(row.date, labelEvery, index, data.length);
                  return (
                    <g key={`${item.key}-${row.date}`}>
                      <circle
                        cx={xAt(index)}
                        cy={yAt(Number(row[item.key]) || 0, panel, max)}
                        r="4"
                        className={`${item.fill} pointer-events-none stroke-white dark:stroke-zinc-950`}
                        strokeWidth="2"
                      />
                      <circle
                        cx={xAt(index)}
                        cy={yAt(Number(row[item.key]) || 0, panel, max)}
                        r="12"
                        fill="transparent"
                        tabIndex={0}
                        role="graphics-symbol"
                        aria-label={`${fmtDate(row.date)}, ${item.label}: ${fmtPrice(row[item.key])}`}
                        onFocus={() => setActive(index)}
                        onBlur={() => setActive(null)}
                        className="cursor-default outline-none"
                      />
                      {panel === series.length - 1 && label != null && (
                        <text x={xAt(index)} y={height - 16} textAnchor="middle" className={`${AXIS_TEXT} text-[9px]`}>
                          {label}
                        </text>
                      )}
                    </g>
                  );
                })}
              </g>
            );
          })}
          {active != null && data[active] != null && (
            <ChartTooltip
              x={xAt(active)}
              y={yAt(Number(data[active].gmv) || 0, 0, maxima[0])}
              label={fmtDate(data[active].date)}
              value={`${fmtPrice(data[active].gmv)} · ${fmtPrice(data[active].platformFee)} phí`}
            />
          )}
        </svg>
      </div>
      <Table>
        <thead>
          <tr>
            <TH>Ngày</TH>
            <TH className="text-right">GMV</TH>
            <TH className="text-right">Phí sàn</TH>
            <TH className="text-right">Rút tiền hoàn tất</TH>
          </tr>
        </thead>
        <BoundedTableBody colSpan={4}>
          {data.map((row) => (
            <tr key={row.date}>
              <TD>{fmtDate(row.date)}</TD>
              <TD className="text-right tabular-nums">{fmtPrice(row.gmv)}</TD>
              <TD className="text-right tabular-nums">{fmtPrice(row.platformFee)}</TD>
              <TD className="text-right tabular-nums">{fmtPrice(row.completedWithdrawals)}</TD>
            </tr>
          ))}
        </BoundedTableBody>
      </Table>
    </div>
  );
}
