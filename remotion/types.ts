export type Word = {text: string; start: number; end: number};

export type ChartSpec = {
  kind: 'bar' | 'line';
  title: string;
  labels: string[];
  values: number[];
  unit?: string; // e.g. "₹" prefix or "%" suffix
  unitPosition?: 'prefix' | 'suffix';
  highlightIndex?: number;
};

export type Visual =
  | {type: 'image'; src: string}
  | {type: 'chart'; chart: ChartSpec}
  | {type: 'title'; text: string}
  | {type: 'gradient'};

export type Scene = {
  audio: string;
  durationSec: number;
  words: Word[];
  onscreen?: string;
  visual: Visual;
  fx?: string[];
};

export type ReelProps = {
  id: string;
  title: string;
  handle: string;
  disclaimer: string;
  scenes: Scene[];
  music?: string | null;
  mode?: 'finance' | 'story';
};
