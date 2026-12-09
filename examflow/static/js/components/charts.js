// Dependency-free SVG charts.
import { computed } from 'vue';

const html = String.raw;

/** Vertical bar chart. data: [{ label, value, title? }] */
export const BarChart = {
  props: {
    data: { type: Array, default: () => [] },
    height: { type: Number, default: 220 },
    max: Number,
    suffix: { type: String, default: '' },
    showValues: { type: Boolean, default: true },
    labelEvery: { type: Number, default: 1 },
  },
  setup(props) {
    const W = 640;
    const pad = { top: 22, right: 8, bottom: 28, left: 34 };
    const geometry = computed(() => {
      const H = props.height;
      const innerW = W - pad.left - pad.right;
      const innerH = H - pad.top - pad.bottom;
      const peak = props.max ?? Math.max(1, ...props.data.map((d) => d.value));
      const niceMax = props.max ?? Math.max(4, Math.ceil(peak / 4) * 4);
      const n = Math.max(props.data.length, 1);
      const slot = innerW / n;
      const barW = Math.min(38, slot * 0.62);
      const bars = props.data.map((d, i) => {
        const h = niceMax ? (d.value / niceMax) * innerH : 0;
        return {
          ...d,
          x: pad.left + i * slot + (slot - barW) / 2,
          y: pad.top + innerH - h,
          w: barW,
          h: Math.max(h, d.value ? 2 : 0),
          cx: pad.left + i * slot + slot / 2,
          showLabel: i % props.labelEvery === 0,
        };
      });
      const ticks = [0, 1, 2, 3, 4].map((i) => ({ value: Math.round((niceMax / 4) * i), y: pad.top + innerH - (innerH / 4) * i }));
      return { H, bars, ticks, baseY: pad.top + innerH };
    });
    return { geometry, W, pad };
  },
  template: html`
    <svg class="chart" :viewBox="'0 0 ' + W + ' ' + geometry.H" role="img">
      <g v-for="t in geometry.ticks" :key="t.y">
        <line class="grid-line" :x1="pad.left" :x2="W - pad.right" :y1="t.y" :y2="t.y" />
        <text class="axis-label" :x="pad.left - 8" :y="t.y + 4" text-anchor="end">{{ t.value }}</text>
      </g>
      <g v-for="(b, i) in geometry.bars" :key="i">
        <rect class="bar" :class="{ alt: b.alt }" :x="b.x" :y="b.y" :width="b.w" :height="b.h" rx="6">
          <title>{{ (b.title || b.label) + ': ' + b.value + suffix }}</title>
        </rect>
        <text v-if="showValues && b.value" class="value-label" :x="b.cx" :y="b.y - 6" text-anchor="middle">{{ b.value }}{{ suffix }}</text>
        <text v-if="b.showLabel" class="axis-label" :x="b.cx" :y="geometry.baseY + 18" text-anchor="middle">{{ b.label }}</text>
      </g>
    </svg>`,
};

/** Donut chart. segments: [{ label, value, color }] */
export const DonutChart = {
  props: {
    segments: { type: Array, default: () => [] },
    size: { type: Number, default: 170 },
    thickness: { type: Number, default: 22 },
    center: [String, Number],
    caption: String,
  },
  setup(props) {
    const r = computed(() => (props.size - props.thickness) / 2);
    const circumference = computed(() => 2 * Math.PI * r.value);
    const arcs = computed(() => {
      const total = props.segments.reduce((s, x) => s + x.value, 0) || 1;
      let offset = 0;
      return props.segments.map((seg) => {
        const length = (seg.value / total) * circumference.value;
        const arc = { ...seg, dash: `${Math.max(length - 3, 0)} ${circumference.value}`, offset: -offset };
        offset += length;
        return arc;
      });
    });
    return { r, arcs };
  },
  template: html`
    <svg :width="size" :height="size" :viewBox="'0 0 ' + size + ' ' + size" class="chart" style="width:auto">
      <circle :cx="size/2" :cy="size/2" :r="r" fill="none" stroke="var(--surface-3)" :stroke-width="thickness" />
      <g :transform="'rotate(-90 ' + size/2 + ' ' + size/2 + ')'">
        <circle v-for="a in arcs" :key="a.label" :cx="size/2" :cy="size/2" :r="r" fill="none"
                :stroke="a.color" :stroke-width="thickness" :stroke-dasharray="a.dash" :stroke-dashoffset="a.offset" stroke-linecap="round">
          <title>{{ a.label }}: {{ a.value }}</title>
        </circle>
      </g>
      <text class="ring-label" :x="size/2" :y="size/2 + 4" text-anchor="middle" font-size="28">{{ center }}</text>
      <text class="ring-sub" :x="size/2" :y="size/2 + 22" text-anchor="middle">{{ caption }}</text>
    </svg>`,
};

/** Circular percentage indicator. */
export const ScoreRing = {
  props: {
    value: { type: Number, default: 0 },
    size: { type: Number, default: 64 },
    stroke: { type: Number, default: 7 },
    color: { type: String, default: 'var(--primary)' },
    label: String,
  },
  setup(props) {
    const r = computed(() => (props.size - props.stroke) / 2);
    const c = computed(() => 2 * Math.PI * r.value);
    const dash = computed(() => `${(Math.min(Math.max(props.value, 0), 100) / 100) * c.value} ${c.value}`);
    return { r, dash };
  },
  template: html`
    <svg :width="size" :height="size" :viewBox="'0 0 ' + size + ' ' + size" style="flex-shrink:0">
      <circle :cx="size/2" :cy="size/2" :r="r" fill="none" stroke="var(--surface-3)" :stroke-width="stroke" />
      <circle :cx="size/2" :cy="size/2" :r="r" fill="none" :stroke="color" :stroke-width="stroke" :stroke-dasharray="dash"
              stroke-linecap="round" :transform="'rotate(-90 ' + size/2 + ' ' + size/2 + ')'" style="transition: stroke-dasharray .8s ease" />
      <text class="ring-label" :x="size/2" :y="size/2 + size*0.07" text-anchor="middle" :font-size="size * 0.24">{{ label ?? Math.round(value) }}</text>
    </svg>`,
};
