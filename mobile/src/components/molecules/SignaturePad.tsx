import { useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, View } from 'react-native';
import Svg, { Polyline } from 'react-native-svg';
import { useTheme } from '@/lib/theme';
import type { SignatureData } from '@/lib/types';

export function SignaturePad({ value, onChange, label = 'Firma dibujada' }: {
  value: SignatureData | null; onChange: (signature: SignatureData | null) => void; label?: string;
}) {
  const { c } = useTheme();
  const [width, setWidth] = useState(1);
  const valueRef = useRef(value);
  const onChangeRef = useRef(onChange);
  valueRef.current = value;
  useEffect(() => { onChangeRef.current = onChange; }, [onChange]);

  const pan = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: (event) => {
      const point = {
        x: Math.max(0, Math.min(320, event.nativeEvent.locationX / width * 320)),
        y: Math.max(0, Math.min(110, event.nativeEvent.locationY / 140 * 110)),
      };
      const next = { strokes: [...(valueRef.current?.strokes ?? []), [point]] };
      valueRef.current = next;
      onChangeRef.current(next);
    },
    onPanResponderMove: (event) => {
      const current = valueRef.current;
      if (!current?.strokes.length) return;
      const point = {
        x: Math.max(0, Math.min(320, event.nativeEvent.locationX / width * 320)),
        y: Math.max(0, Math.min(110, event.nativeEvent.locationY / 140 * 110)),
      };
      const strokes = current.strokes.map((stroke, index) =>
        index === current.strokes.length - 1 && stroke.length < 500 ? [...stroke, point] : stroke,
      );
      const next = { strokes };
      valueRef.current = next;
      onChangeRef.current(next);
    },
  }), [width]);

  return (
    <View
      {...pan.panHandlers}
      accessibilityRole="image"
      accessibilityLabel={label}
      onLayout={(event) => setWidth(Math.max(1, event.nativeEvent.layout.width))}
      style={{ height: 140, borderWidth: 1, borderColor: c.line2, borderRadius: 8, backgroundColor: c.surface, overflow: 'hidden' }}
    >
      <Svg width="100%" height="100%" viewBox="0 0 320 110" preserveAspectRatio="none">
        {value?.strokes.map((stroke, index) => (
          <Polyline key={index} points={stroke.map((point) => `${point.x},${point.y}`).join(' ')}
            fill="none" stroke={c.ink} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
        ))}
      </Svg>
    </View>
  );
}

export function SignaturePreview({ value, label = 'Firma registrada' }: { value: SignatureData; label?: string }) {
  const { c } = useTheme();
  return (
    <View accessibilityRole="image" accessibilityLabel={label}
      style={{ height: 110, borderWidth: 1, borderColor: c.line, borderRadius: 8, backgroundColor: c.surface, overflow: 'hidden' }}>
      <Svg width="100%" height="100%" viewBox="0 0 320 110" preserveAspectRatio="none">
        {value.strokes.map((stroke, index) => (
          <Polyline key={index} points={stroke.map((point) => `${point.x},${point.y}`).join(' ')}
            fill="none" stroke={c.ink} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
        ))}
      </Svg>
    </View>
  );
}
