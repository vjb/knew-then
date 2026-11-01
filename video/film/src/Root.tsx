import React from 'react';
import {Composition} from 'remotion';
import {Film} from './Film';
import plan from '../public/plan.json';

export const Root: React.FC = () => (
  <Composition id="film" component={Film} durationInFrames={plan.totalFrames} fps={plan.fps} width={1920} height={1080} />
);
