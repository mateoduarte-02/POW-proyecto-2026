import { StyleSheet, Text, type TextProps, type TextStyle } from 'react-native';
import { useTheme } from '@/lib/theme';

/** Átomo: texto con la escala tipográfica del sistema. */
type Variant = 'display' | 'title' | 'heading' | 'body' | 'label' | 'sub' | 'mono' | 'eyebrow';
const SIZES: Record<Variant, { fontSize: number; fontWeight?: '400' | '500' | '600'; lineHeight?: number; letterSpacing?: number }> = {
  display: { fontSize: 34, fontWeight: '600', lineHeight: 40, letterSpacing: -0.5 },
  title: { fontSize: 20, fontWeight: '600', lineHeight: 26 },
  heading: { fontSize: 16, fontWeight: '600', lineHeight: 22 },
  body: { fontSize: 15, lineHeight: 21 },
  label: { fontSize: 14, fontWeight: '500', lineHeight: 20 },
  sub: { fontSize: 13, lineHeight: 18 },
  mono: { fontSize: 12.5, lineHeight: 17 },
  eyebrow: { fontSize: 11.5, fontWeight: '500', letterSpacing: 0.7, lineHeight: 16 },
};

export function AppText({ variant = 'body', tone, style, children, ...rest }: TextProps & { variant?: Variant; tone?: 'muted' | 'warn' | 'danger' | 'ok' | 'accent' | 'inverse' }) {
  const { c, fontScale } = useTheme();
  const tones = { muted: c.ink3, warn: c.warn, danger: c.danger, ok: c.ok, accent: c.accent, inverse: c.accentInk };
  const resolved = StyleSheet.flatten([SIZES[variant], style]) as TextStyle;
  const scaled: TextStyle = {
    ...resolved,
    fontSize: (resolved.fontSize ?? 14) * fontScale,
    lineHeight: resolved.lineHeight ? resolved.lineHeight * fontScale : undefined,
    letterSpacing: resolved.letterSpacing ? resolved.letterSpacing * fontScale : undefined,
    color: resolved.color ?? (tone ? tones[tone] : variant === 'sub' || variant === 'eyebrow' ? c.ink3 : c.ink),
  };
  return (
    <Text
      {...rest}
      maxFontSizeMultiplier={1.6}
      style={[{ fontFamily: variant === 'mono' ? 'Courier' : undefined }, variant === 'eyebrow' && { textTransform: 'uppercase' }, scaled]}
    >
      {children}
    </Text>
  );
}
