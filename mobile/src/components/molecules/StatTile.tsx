import { Card } from '../atoms/Card';
import { AppText } from '../atoms/AppText';

/** Molécula: indicador numérico con etiqueta. */
export function StatTile({ value, label, tone }: { value: number | string; label: string; tone?: 'warn' | 'danger' }) {
  return (
    <Card style={{ flex: 1, padding: 12, gap: 2 }} accessible accessibilityLabel={`${label}: ${value}`}>
      <AppText variant="title" tone={tone} style={{ fontSize: 24 }}>{String(value)}</AppText>
      <AppText variant="sub" style={{ fontSize: 12 }}>{label}</AppText>
    </Card>
  );
}
