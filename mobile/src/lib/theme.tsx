import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

/**
 * Tokens de color compartidos con la web. Modo claro por defecto: el oscuro
 * solo se activa si la persona lo elige (se recuerda en el dispositivo).
 * Todas las combinaciones de texto/fondo superan 4.5:1 de contraste.
 */
const light = {
  bg: '#F3F4F6', surface: '#FFFFFF', surface2: '#F7F8F9', line: '#E2E5E9', line2: '#CDD2D8',
  ink: '#15191E', ink2: '#454D57', ink3: '#5C6470',
  accent: '#1D4E89', accentInk: '#FFFFFF', accentSoft: '#E8EEF6',
  warn: '#7E4D00', warnBg: '#FCEFD8', danger: '#9B2C25', dangerBg: '#FAE6E4', ok: '#1B6340', okBg: '#E1F1E7',
  camera: '#0E1013',
};
const dark: typeof light = {
  bg: '#0F1114', surface: '#171A1F', surface2: '#1C2026', line: '#2A2F37', line2: '#3A414B',
  ink: '#E6E8EB', ink2: '#B4BBC4', ink3: '#99A2AD',
  accent: '#8DB6E8', accentInk: '#0D1218', accentSoft: '#1C2939',
  warn: '#F0C26E', warnBg: '#3A2D12', danger: '#F0A39C', dangerBg: '#3A1C1A', ok: '#86D1A3', okBg: '#16301F',
  camera: '#000000',
};
export type Colors = typeof light;

export const STATUS_COLORS = (c: Colors, dark: boolean): Record<string, { bg: string; fg: string }> => ({
  borrador: { bg: dark ? '#262A31' : '#EDEFF2', fg: dark ? '#C3C9D1' : '#454D57' },
  revision: { bg: c.warnBg, fg: dark ? '#F0C26E' : '#7A4A00' },
  aprobado: { bg: dark ? '#1C2B3E' : '#E4EDF8', fg: dark ? '#9CC2EE' : '#1D4E89' },
  firmado: { bg: c.okBg, fg: c.ok },
  rescindido: { bg: c.dangerBg, fg: c.danger },
  archivado: { bg: dark ? '#2A2826' : '#ECEAE6', fg: dark ? '#C2BCB4' : '#55504A' },
});

export const font = { regular: 'System', mono: 'Courier' };
export const space = (n: number) => n * 4;

const KEY = 'convenios.theme';
const FONT_SCALE_KEY = 'convenios.font-scale';
const Ctx = createContext<{ c: Colors; dark: boolean; fontScale: number; toggle: () => void; setFontScale: (value: number) => void }>({
  c: light, dark: false, fontScale: 1, toggle: () => {}, setFontScale: () => {},
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [isDark, setDark] = useState(false);
  const [fontScale, setFontScaleState] = useState(1);
  useEffect(() => {
    AsyncStorage.getItem(KEY).then((v) => setDark(v === 'dark')).catch((error) => console.warn('No se pudo leer el tema guardado.', error));
    AsyncStorage.getItem(FONT_SCALE_KEY).then((value) => {
      const parsed = Number(value);
      if (Number.isFinite(parsed)) setFontScaleState(Math.max(0.85, Math.min(1.4, parsed)));
    }).catch((error) => console.warn('No se pudo leer el tamaño de letra guardado.', error));
  }, []);
  const toggle = useCallback(() => {
    setDark((d) => {
      AsyncStorage.setItem(KEY, d ? 'light' : 'dark').catch((error) => console.warn('No se pudo guardar el tema.', error));
      return !d;
    });
  }, []);
  const setFontScale = useCallback((value: number) => {
    const next = Math.max(0.85, Math.min(1.4, value));
    setFontScaleState(next);
    AsyncStorage.setItem(FONT_SCALE_KEY, String(next)).catch((error) => console.warn('No se pudo guardar el tamaño de letra.', error));
  }, []);
  const value = useMemo(() => ({ c: isDark ? dark : light, dark: isDark, fontScale, toggle, setFontScale }), [isDark, fontScale, toggle, setFontScale]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useTheme = () => useContext(Ctx);
