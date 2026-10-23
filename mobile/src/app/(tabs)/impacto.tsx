import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { AppText } from '@/components/atoms/AppText';
import { Card } from '@/components/atoms/Card';
import { Stepper } from '@/components/molecules/Stepper';
import { ScreenHeader } from '@/components/organisms/ScreenHeader';
import { useTheme } from '@/lib/theme';

/**
 * Sostenibilidad institucional (adaptación del requisito de monetización).
 * No hay cobros: la pantalla estima el valor del sistema en tiempo
 * administrativo ahorrado, con supuestos explícitos y editables.
 */
const ASSUMPTIONS = [
  { label: 'Búsqueda de antecedentes', before: 20, after: 3, unit: 'min por consulta' },
  { label: 'Control de vencimientos', before: 15, after: 1, unit: 'min por convenio al mes' },
  { label: 'Circuito de revisión', before: 25, after: 10, unit: 'min por instancia' },
];

export default function ImpactoScreen() {
  const { c } = useTheme();
  const [agreements, setAgreements] = useState(30);
  const [searches, setSearches] = useState(40);
  const [reviews, setReviews] = useState(8);

  const minutes = searches * (20 - 3) + agreements * (15 - 1) + reviews * (25 - 10);
  const hours = Math.round(minutes / 60);
  const days = (minutes / 60 / 6).toFixed(1).replace('.', ',');

  const row = (label: string, sub: string, value: number, set: (v: number) => void, step: number, max: number, last = false) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: 14, borderBottomWidth: last ? 0 : 1, borderBottomColor: c.line }}>
      <View style={{ flex: 1 }}><AppText variant="label">{label}</AppText><AppText variant="sub">{sub}</AppText></View>
      <Stepper value={value} onChange={set} step={step} min={0} max={max} label={label} />
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <ScreenHeader title="Impacto estimado" />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 16 }}>
        <Card style={{ padding: 18, gap: 4 }} accessible accessibilityLabel={`Tiempo estimado ahorrado por mes: ${hours} horas, equivalente a ${days} jornadas`}>
          <AppText variant="sub">Tiempo administrativo estimado que se ahorra por mes</AppText>
          <AppText variant="display" style={{ fontSize: 40, lineHeight: 46 }}>{hours} h</AppText>
          <AppText variant="sub">Equivale a {days} jornadas de 6 horas.</AppText>
        </Card>
        <View style={{ gap: 8 }}>
          <AppText variant="eyebrow" accessibilityRole="header">Volumen mensual de la unidad</AppText>
          <Card>
            {row('Consultas de antecedentes', 'por mes', searches, setSearches, 5, 500)}
            {row('Convenios con seguimiento', 'activos', agreements, setAgreements, 5, 500)}
            {row('Instancias de revisión', 'por mes', reviews, setReviews, 1, 100, true)}
          </Card>
        </View>
        <View style={{ gap: 8 }}>
          <AppText variant="eyebrow" accessibilityRole="header">Supuestos del cálculo</AppText>
          <Card style={{ padding: 14, gap: 10 }}>
            {ASSUMPTIONS.map((a) => (
              <AppText key={a.label} variant="body" style={{ fontSize: 14, color: c.ink2 }}>{a.label}: de {a.before} a {a.after} {a.unit}.</AppText>
            ))}
            <AppText variant="sub">Valores de referencia para la simulación, a validar con el área de convenios. No hay cobros ni planes pagos: es una herramienta universitaria pública.</AppText>
          </Card>
        </View>
      </ScrollView>
    </View>
  );
}
