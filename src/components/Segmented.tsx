import { Pressable, Text, View } from 'react-native';
import { FONT } from '@/components/typography';
import { colors } from './ui';

/** A row of equal-width options at the top of a tab, like iOS's segmented control. */
export function Segmented<T extends string>({ options, value, onChange }: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <View style={{ flexDirection: 'row', backgroundColor: colors.track, borderRadius: 10, padding: 3, marginHorizontal: 14, marginTop: 10, marginBottom: 4 }}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(o.value)}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            style={{
              flex: 1,
              paddingVertical: 8,
              borderRadius: 8,
              alignItems: 'center',
              backgroundColor: active ? colors.card : 'transparent',
              shadowColor: '#000',
              shadowOpacity: active ? 0.08 : 0,
              shadowRadius: 3,
              shadowOffset: { width: 0, height: 1 },
            }}
          >
            <Text style={{ fontFamily: FONT, fontWeight: active ? '800' : '600', color: active ? colors.text : colors.muted, fontSize: 14 }}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}
