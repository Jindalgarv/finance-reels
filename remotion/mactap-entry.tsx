// Entry point for the MacTap reels alone, so that rendering them needs no web fonts:
// npx remotion render remotion/mactap-entry.tsx MacTapV2 out.mp4 --gl=swangle
import React from 'react';
import {Composition, registerRoot} from 'remotion';
import {MacTap, MacTapProps} from './MacTap';
import {MacTapV2, MacTapV2Props} from './MacTapV2';
import mactap from '../public/tech/mactap.json';
import mactapV2 from '../public/tech/mactap-v2.json';

registerRoot(() => (
  <>
  <Composition id="MacTap" component={MacTap} width={1080} height={1920} fps={30}
    durationInFrames={Math.floor(mactap.total * 30)} defaultProps={mactap as unknown as MacTapProps} />
  <Composition id="MacTapV2" component={MacTapV2} width={1080} height={1920} fps={30}
    durationInFrames={Math.floor(mactapV2.total * 30)} defaultProps={mactapV2 as unknown as MacTapV2Props} />
  </>
));
