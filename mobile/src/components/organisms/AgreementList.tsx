import { View } from 'react-native';
import { router } from 'expo-router';
import { validity } from '@/lib/format';
import type { Agreement } from '@/lib/types';
import { AppText } from '../atoms/AppText';
import { Card } from '../atoms/Card';
import { StatusBadge } from '../atoms/StatusBadge';
import { ListRow } from '../molecules/ListRow';

/**
 * Organismo: lista de convenios. Compone la molécula ListRow con los átomos
 * StatusBadge y AppText. Se reutiliza en Inicio y en Convenios.
 */
export function AgreementList({ items, mode = 'status', empty }: { items: Agreement[]; mode?: 'status' | 'deadline'; empty: string }) {
  if (items.length === 0) {
    return <Card style={{ padding: 24, alignItems: 'center' }}><AppText variant="sub">{empty}</AppText></Card>;
  }
  return (
    <Card>
      {items.map((a, i) => {
        const v = validity(a);
        return (
          <ListRow key={a.id} last={i === items.length - 1} eyebrow={a.code} title={a.title} subtitle={mode === 'status' ? a.type_label : a.unit?.name}
            onPress={() => router.push(`/convenio/${a.id}`)}
            accessibilityLabel={`${a.code}, ${a.title}, ${a.status_label}${v.text ? ', ' + v.text : ''}`}
            right={mode === 'status'
              ? <StatusBadge status={a.status} label={a.status_label} />
              : <View style={{ alignItems: 'flex-end' }}><AppText variant="sub" tone={v.tone === 'muted' ? undefined : v.tone} style={{ fontWeight: '500' }}>{v.text}</AppText></View>} />
        );
      })}
    </Card>
  );
}
