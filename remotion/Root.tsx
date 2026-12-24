import React from 'react';
import {Composition, CalculateMetadataFunction} from 'remotion';
import {Reel} from './Reel';
import {ReelProps} from './types';
import {FPS, PAD_SEC} from './constants';
import {HoldPad, HoldPadProps} from './HoldPad';
import {HoldPadV2, V2Props} from './HoldPadV2';
import holdpadV2 from '../public/tech/holdpad-v2.json';
import holdpad from '../public/tech/holdpad-timeline.json';

const sample: ReelProps = {
  id: 'sample',
  title: 'Sample',
  handle: '@yourhandle',
  disclaimer: 'For education only. Not financial advice.',
  music: null,
  scenes: [
    {
      audio: '',
      durationSec: 3,
      words: [
        {text: 'Money', start: 0, end: 0.5},
        {text: 'doubles', start: 0.5, end: 1.1},
        {text: 'with', start: 1.1, end: 1.4},
        {text: 'the', start: 1.4, end: 1.6},
        {text: 'Rule', start: 1.6, end: 2.0},
        {text: 'of', start: 2.0, end: 2.2},
        {text: '72', start: 2.2, end: 2.9},
      ],
      visual: {type: 'title', text: 'The Rule of 72'},
    },
    {
      audio: '',
      durationSec: 4,
      words: [],
      onscreen: '₹1 lakh at 12% a year',
      visual: {
        type: 'chart',
        chart: {
          kind: 'bar',
          title: 'Value of ₹1 lakh at 12% a year',
          labels: ['Year 0', 'Year 6', 'Year 12', 'Year 18'],
          values: [1, 1.97, 3.9, 7.69],
          unit: '₹',
          unitPosition: 'prefix',
          highlightIndex: 1,
        },
      },
    },
  ],
};

const calculateMetadata: CalculateMetadataFunction<ReelProps> = ({props}) => {
  const total = props.scenes.reduce(
    (acc, s) => acc + Math.ceil((s.durationSec + PAD_SEC) * FPS),
    0,
  );
  return {durationInFrames: Math.max(total, FPS)};
};

export const RemotionRoot: React.FC = () => (
  <>
  <Composition
    id="HoldPad"
    component={HoldPad}
    width={1080}
    height={1920}
    fps={60}
    durationInFrames={Math.floor(holdpad.total * 60)}
    defaultProps={holdpad as HoldPadProps}
  />
  <Composition
    id="HoldPadV2"
    component={HoldPadV2}
    width={1080}
    height={1920}
    fps={30}
    durationInFrames={Math.floor(holdpadV2.total * 30)}
    defaultProps={holdpadV2 as unknown as V2Props}
  />
  <Composition
    id="Reel"
    component={Reel}
    width={1080}
    height={1920}
    fps={FPS}
    durationInFrames={300}
    defaultProps={sample}
    calculateMetadata={calculateMetadata}
  />
  </>
);
