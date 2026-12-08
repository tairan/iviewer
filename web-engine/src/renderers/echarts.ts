import { use, init } from 'echarts/core';
import type { EChartsType } from 'echarts/core';
import {
  BarChart,
  LineChart,
  PieChart,
  ScatterChart,
  RadarChart,
  GaugeChart,
  FunnelChart,
  HeatmapChart,
  TreemapChart,
  SunburstChart,
  GraphChart,
  SankeyChart,
  BoxplotChart,
  CandlestickChart,
  ParallelChart,
  EffectScatterChart,
} from 'echarts/charts';
import {
  TitleComponent,
  TooltipComponent,
  GridComponent,
  LegendComponent,
  DatasetComponent,
  TransformComponent,
  VisualMapComponent,
  PolarComponent,
  RadarComponent,
  DataZoomComponent,
  MarkPointComponent,
  MarkLineComponent,
  MarkAreaComponent,
  GraphicComponent,
  AxisPointerComponent,
  SingleAxisComponent,
  TimelineComponent,
} from 'echarts/components';
import { SVGRenderer } from 'echarts/renderers';
import { sanitize } from '../core/sanitizer';

use([
  BarChart, LineChart, PieChart, ScatterChart, RadarChart, GaugeChart, FunnelChart,
  HeatmapChart, TreemapChart, SunburstChart, GraphChart, SankeyChart, BoxplotChart,
  CandlestickChart, ParallelChart, EffectScatterChart, TitleComponent, TooltipComponent,
  GridComponent, LegendComponent, DatasetComponent, TransformComponent, VisualMapComponent,
  PolarComponent, RadarComponent, DataZoomComponent, MarkPointComponent, MarkLineComponent,
  MarkAreaComponent, GraphicComponent, AxisPointerComponent, SingleAxisComponent,
  TimelineComponent, SVGRenderer,
]);

function rejectExternalValues(value: unknown, path = 'option'): void {
  if (typeof value === 'string' && /^(?:https?:|data:|file:|javascript:|\/\/)/i.test(value.trim()))
    throw Error(`ECharts must be fully offline: external URL at ${path}`);
  if (Array.isArray(value)) {
    value.forEach((item, index) => rejectExternalValues(item, `${path}[${index}]`));
    return;
  }
  if (!value || typeof value !== 'object') return;
  for (const [key, child] of Object.entries(value)) {
    const childPath = `${path}.${key}`;
    if (/^(?:image|backgroundImage)$/i.test(key) || (path.includes('.graphic') && typeof child === 'string'))
      throw Error(`ECharts offline image resources are disabled at ${childPath}`);
    rejectExternalValues(child, childPath);
  }
}

function dimension(value: unknown, fallback: number) {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(120, Math.min(1600, Math.round(value))) : fallback;
}

export function render(source: string, dark: boolean): string {
  let option: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(source);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw Error('configuration must be a JSON object');
    option = parsed as Record<string, unknown>;
  } catch (error) {
    throw Error(`Invalid ECharts JSON: ${error instanceof Error ? error.message : String(error)}`);
  }
  rejectExternalValues(option);
  const width = dimension(option.width, 680), height = dimension(option.height, 380);
  let chart: EChartsType | undefined;
  try {
    chart = init(null, dark ? 'dark' : undefined, { renderer: 'svg', ssr: true, width, height });
    chart.setOption({ ...option, width: undefined, height: undefined, animation: false });
    const output = chart.renderToSVGString();
    if (!output) throw Error('ECharts produced no SVG output');
    const document = new DOMParser().parseFromString(output, 'image/svg+xml');
    const svg = document.documentElement;
    if (!svg || svg.localName.toLowerCase() !== 'svg') throw Error('ECharts produced invalid SVG output');
    svg.setAttribute('width', String(width));
    svg.setAttribute('height', String(height));
    if (!svg.getAttribute('viewBox')) svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    return sanitize(svg.outerHTML, true);
  } finally {
    chart?.dispose();
  }
}
