import { useEffect, useId, useState } from 'react';
import { AccessibilityInfo, View } from 'react-native';
import Svg, { ClipPath, Defs, G, Path } from 'react-native-svg';

import { createCloth, drawCloth, settleCloth, stepCloth, type ClothFrame } from './cloth';
import type { ContourResult } from './contour-core';
import { styles as s } from './styles';

const shades = ['#007D64', '#0C9874', '#27B989', '#53D6A2', '#88EDBB', '#B6FFDA'];

export function ContourBlanket({ contour }: { contour: ContourResult }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const [frame, setFrame] = useState<ClothFrame>();
  useEffect(() => {
    const cloth = createCloth(contour);
    let handle = 0;
    let disposed = false;
    let previous = 0;
    const animate = (now: number) => {
      if (disposed) return;
      if (!previous) previous = now;
      if (now - previous >= 32) {
        stepCloth(cloth, (now - previous) / 1000);
        previous = now;
        setFrame(drawCloth(cloth));
      }
      if (cloth.elapsed < 4) handle = requestAnimationFrame(animate);
    };
    const motion = (reduce: boolean) => {
      cancelAnimationFrame(handle);
      if (disposed) return;
      if (reduce) settleCloth(cloth);
      setFrame(drawCloth(cloth));
      if (!reduce && cloth.elapsed < 4) handle = requestAnimationFrame(animate);
    };
    AccessibilityInfo.isReduceMotionEnabled().then(motion).catch(() => motion(false));
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', motion);
    return () => { disposed = true; cancelAnimationFrame(handle); subscription.remove(); };
  }, [contour]);

  return <View pointerEvents="none" style={s.contourOverlay}>
    <Svg width="100%" height="100%" viewBox={`0 0 ${contour.width} ${contour.height}`} preserveAspectRatio="xMidYMid meet">
      <Defs><ClipPath id={id}><Path d={contour.path} /></ClipPath></Defs>
      {frame && <G clipPath={`url(#${id})`} opacity={frame.opacity}>
        {frame.shades.map((path, i) => <Path key={i} d={path} fill={shades[i]} fillOpacity={0.13 + i * 0.023} />)}
        <Path d={frame.lines} fill="none" stroke="#85F4C8" strokeWidth={0.12} strokeOpacity={0.38} />
        <Path d={frame.dots} fill="none" stroke="#C7FFE6" strokeWidth={0.32} strokeLinecap="round" strokeOpacity={0.85} />
        <Path d={frame.contact} fill="none" stroke="#E9FFF5" strokeWidth={0.62} strokeLinecap="round" strokeOpacity={0.8} />
      </G>}
    </Svg>
  </View>;
}
