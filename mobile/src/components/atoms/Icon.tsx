import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { useTheme } from '@/lib/theme';

/** Átomo: íconos de trazo, decorativos (la etiqueta accesible va en el control). */
export type IconName = 'home' | 'file' | 'qr' | 'bell' | 'chart' | 'users' | 'sync' | 'plus' | 'calendar' | 'search' | 'sun' | 'moon' | 'left' | 'right' | 'clock' | 'alert' | 'check' | 'x' | 'pin' | 'finger' | 'back' | 'settings' | 'logout' | 'lock' | 'help';

export function Icon({ name, size = 22, color }: { name: IconName; size?: number; color?: string }) {
  const { c } = useTheme();
  const s = color ?? c.ink2;
  const p = { stroke: s, strokeWidth: 1.6, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, fill: 'none' };
  const shapes: Record<IconName, React.ReactNode> = {
    home: <><Path d="M3 10.5 12 3l9 7.5" {...p} /><Path d="M5 9.5V21h14V9.5" {...p} /></>,
    file: <><Path d="M14 3H6v18h12V7z" {...p} /><Path d="M14 3v4h4M9 12h6M9 16h6" {...p} /></>,
    qr: <><Path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4z" {...p} /><Path d="M14 14h2v2h-2zM18 14h2M14 18h2M18 18h2v2" {...p} /></>,
    bell: <><Path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z" {...p} /><Path d="M10 20a2 2 0 0 0 4 0" {...p} /></>,
    chart: <Path d="M4 20V11M10 20V5M16 20v-6M2 20h20" {...p} />,
    users: <><Circle cx={9} cy={8} r={3} {...p} /><Path d="M3.5 20v-1.5a5.5 5.5 0 0 1 11 0V20zM16 5.5a3 3 0 0 1 0 5.8M17 14a5 5 0 0 1 3.5 4.8V20h-3" {...p} /></>,
    sync: <><Path d="M20 11a8 8 0 0 0-14.9-4M5 3v4h4M4 13a8 8 0 0 0 14.9 4M19 21v-4h-4" {...p} /></>,
    plus: <Path d="M12 5v14M5 12h14" {...p} />,
    calendar: <><Rect x={3} y={5} width={18} height={16} rx={2} {...p} /><Path d="M7 3v4M17 3v4M3 10h18" {...p} /></>,
    search: <><Circle cx={11} cy={11} r={6.5} {...p} /><Path d="m20 20-4.4-4.4" {...p} /></>,
    sun: <><Circle cx={12} cy={12} r={4} {...p} /><Path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" {...p} /></>,
    moon: <Path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z" {...p} />,
    left: <Path d="m15 6-6 6 6 6" {...p} />,
    right: <Path d="m9 6 6 6-6 6" {...p} />,
    back: <Path d="M9 5h11v14H9l-6-7z M12 9l5 6M17 9l-5 6" {...p} />,
    clock: <><Circle cx={12} cy={12} r={8.5} {...p} /><Path d="M12 7.5V12l3 2" {...p} /></>,
    alert: <><Path d="M12 4 2.5 20h19z" {...p} /><Path d="M12 10v4M12 17v.5" {...p} /></>,
    check: <Path d="m5 12 4.5 4.5L19 7" {...p} />,
    x: <Path d="M6 6l12 12M18 6 6 18" {...p} />,
    pin: <><Path d="M12 21s7-6.2 7-11.5a7 7 0 0 0-14 0C5 14.8 12 21 12 21z" {...p} /><Circle cx={12} cy={9.5} r={2.5} {...p} /></>,
    finger: <><Path d="M8 20c1-2 1.5-4.5 1.5-8a2.5 2.5 0 0 1 5 0c0 1.5 0 3-.3 4.5" {...p} /><Path d="M5 17c.6-1.6 1-3.2 1-5a6 6 0 0 1 12 0c0 3-.4 5.5-1.2 8M12 12c0 3.5-.6 6-1.6 8.5" {...p} /></>,
    settings: <><Circle cx={12} cy={12} r={3} {...p} /><Path d="M19 12a7 7 0 0 0-.1-1.2l2-1.5-2-3.4-2.3.9a7 7 0 0 0-2-1.2L14.2 3h-4l-.4 2.6a7 7 0 0 0-2 1.2l-2.4-.9-2 3.4 2 1.5a7 7 0 0 0 0 2.4l-2 1.5 2 3.4 2.4-.9a7 7 0 0 0 2 1.2l.4 2.6h4l.4-2.6a7 7 0 0 0 2-1.2l2.3.9 2-3.4-2-1.5c.1-.4.1-.8.1-1.2z" {...p} /></>,
    logout: <><Path d="M15 4h4v16h-4" {...p} /><Path d="M10 8l-4 4 4 4M6 12h10" {...p} /></>,
    lock: <><Rect x={5} y={11} width={14} height={9} rx={1.5} {...p} /><Path d="M8 11V8a4 4 0 0 1 8 0v3" {...p} /></>,
    help: <><Circle cx={12} cy={12} r={9} {...p} /><Path d="M9.5 9a2.6 2.6 0 1 1 4.3 2c-1 .9-1.8 1.2-1.8 2.7M12 17.5v.1" {...p} /></>,
  };
  return <Svg width={size} height={size} viewBox="0 0 24 24" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">{shapes[name]}</Svg>;
}
