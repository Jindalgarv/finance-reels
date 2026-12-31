// Entry point for the MacTap reel alone, so that rendering it needs no web fonts:
// npx remotion render remotion/mactap-entry.tsx MacTap out.mp4 --gl=swangle
import React from 'react';
import {Composition, registerRoot} from 'remotion';
import {MacTap, MacTapProps} from './MacTap';
import mactap from '../public/tech/mactap.json';

registerRoot(() => (
  <Composition id="MacTap" component={MacTap} width={1080} height={1920} fps={30}
    durationInFrames={Math.floor(mactap.total * 30)} defaultProps={mactap as unknown as MacTapProps} />
));
