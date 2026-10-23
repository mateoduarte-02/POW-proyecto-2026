import * as Location from 'expo-location';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { findCampus } from '@/lib/geo';
import { useSession } from '@/lib/session';
import { useTheme } from '@/lib/theme';
import type { Unit } from '@/lib/types';
import { AppText } from '../atoms/AppText';
import { Button } from '../atoms/Button';
import { Card } from '../atoms/Card';
import { Icon } from '../atoms/Icon';

/**
 * Organismo: reconocimiento opcional de sede.
 * - Pide permiso de ubicación "mientras se usa" y consulta UNA sola posición.
 * - Si no se autoriza o no está en ninguna sede, ofrece elegir la sede a mano.
 * - El cálculo es local: la ubicación no se envía al servidor ni se guarda.
 */
export function SedeCard({ counts }: { counts: Record<number, number> }) {
  const { units } = useSession();
  const { c } = useTheme();
  const [state, setState] = useState<'idle' | 'locating' | 'found' | 'none' | 'denied'>('idle');
  const [unit, setUnit] = useState<Unit | null>(null);
  const [campusName, setCampusName] = useState('');
  const [manual, setManual] = useState(false);

  const locate = async () => {
    setState('locating');
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) { setState('denied'); return; }
      const pos = (await Location.getLastKnownPositionAsync({ maxAge: 5 * 60_000, requiredAccuracy: 300 }))
        ?? (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
      const hit = findCampus(units, pos.coords.latitude, pos.coords.longitude);
      if (hit) { setUnit(hit.unit); setCampusName(`${hit.campus.name} · ${hit.campus.city}`); setState('found'); }
      else setState('none');
    } catch { setState('none'); }
  };

  useEffect(() => { if (units.length) locate(); /* una sola vez al abrir */ // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [units.length]);

  const lead = state === 'found' ? 'Detectamos que estás en' : state === 'locating' ? 'Buscando tu sede…' : unit ? 'Sede seleccionada' : state === 'denied' ? 'Ubicación no autorizada' : 'No estás en una sede reconocida';

  return (
    <Card>
      <View style={{ flexDirection: 'row', gap: 12, padding: 16, alignItems: 'flex-start' }}>
        <View style={{ width: 40, height: 40, borderRadius: 8, backgroundColor: c.accentSoft, alignItems: 'center', justifyContent: 'center' }}><Icon name="pin" color={c.accent} /></View>
        <View style={{ flex: 1, gap: 2 }}>
          <AppText variant="sub">{lead}</AppText>
          <AppText variant="heading">{unit?.name ?? 'Elegí una sede para ver sus convenios'}</AppText>
          {unit && <AppText variant="sub">{campusName || 'Selección manual'} · {counts[unit.id] ?? 0} convenios</AppText>}
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingBottom: 14 }}>
        <Button label="Ver convenios" onPress={() => unit && router.push({ pathname: '/convenios', params: { unit: String(unit.id) } })} disabled={!unit} style={{ flex: 1 }} />
        <Button label={manual ? 'Cerrar' : 'Elegir sede'} variant="secondary" onPress={() => setManual((m) => !m)} style={{ flex: 1 }} />
      </View>
      {manual && (
        <View accessibilityRole="radiogroup" accessibilityLabel="Elegir sede">
          {units.map((u) => (
            <Pressable key={u.id} accessibilityRole="radio" accessibilityState={{ checked: unit?.id === u.id }}
              onPress={() => { setUnit(u); setCampusName(''); setManual(false); setState('idle'); }}
              style={({ pressed }) => ({ paddingHorizontal: 16, paddingVertical: 12, minHeight: 48, borderTopWidth: 1, borderTopColor: c.line, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: pressed ? c.surface2 : 'transparent' })}>
              <AppText variant="body">{u.name}</AppText>
              <AppText variant="sub">{[...new Set(u.campuses.map((x) => x.city))].join(' · ')}</AppText>
            </Pressable>
          ))}
        </View>
      )}
      <View style={{ paddingHorizontal: 16, paddingVertical: 10, borderTopWidth: 1, borderTopColor: c.line }}>
        <AppText variant="sub" style={{ fontSize: 12.5 }}>
          {state === 'denied' ? 'Sin permiso de ubicación: podés elegir la sede manualmente. ' : ''}La ubicación se consulta una sola vez al abrir y no se hace seguimiento.
        </AppText>
      </View>
    </Card>
  );
}
