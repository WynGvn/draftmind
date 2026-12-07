import { Pressable, Text, View } from 'react-native';
import { FONT } from '@/components/typography';
import { colors, elev, radius, space } from './ui';

/** A row of equal-width options at the top of a tab, like iOS's segmented control. */
export function Segmented<T extends string>({ options, value, onChange }: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <View
      style={{
        flexDirection: 'row',
        backgroundColor: colors.track,
        borderRadius: radius.md,
        borderWidth: 1,
        borderColor: colors.border,
        padding: 3,
        marginHorizontal: 14,
        marginTop: 10,
        marginBottom: space.xxs,
      }}
    >
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(o.value)}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            style={[
              {
                flex: 1,
                paddingVertical: 10,
                borderRadius: radius.sm,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: active ? colors.card : 'transparent',
              },
              active && elev.low,
            ]}
          >
            <Text style={{ fontFamily: FONT, fontWeight: active ? '700' : '600', color: active ? colors.text : colors.muted, fontSize: 14, letterSpacing: -0.1 }}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
