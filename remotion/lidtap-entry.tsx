// Entry point for the LidTap reel alone, so that rendering it needs no web fonts:
// npx remotion render remotion/lidtap-entry.tsx LidTap out.mp4 --gl=swangle
import React from 'react';
import {Composition, registerRoot} from 'remotion';
import {LidTap, LidTapProps} from './LidTap';
import data from '../public/tech/lidtap.json';

registerRoot(() => (
  <Composition id="LidTap" component={LidTap} width={1080} height={1920} fps={30}
    durationInFrames={Math.floor(data.total * 30)} defaultProps={data as unknown as LidTapProps} />
));
