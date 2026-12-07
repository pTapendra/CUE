import React from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { radius, space, type, useTokens } from '../tokens';
import { ripple } from './feedback';

/** Today's way into the reminders inbox, with how many reminders are waiting (no badge, no dot). */
export function InboxButton({ count, onPress }: { count: number; onPress: () => void }) {
  const { colors } = useTokens();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={count === 0 ? 'Reminders' : `Reminders, ${count} waiting`}
      onPress={onPress}
      android_ripple={ripple(colors.accent, { borderless: true })}
      style={({ pressed }) => [styles.base, pressed && { backgroundColor: colors.accentTint }]}
    >
      <Ionicons name="notifications-outline" size={22} color={colors.accent} />
      {count > 0 ? <Text style={[type.meta, styles.count, { color: colors.accent }]}>{String(count)}</Text> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: { minWidth: 44, minHeight: 44, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 2, paddingHorizontal: space.xs },
  count: { fontWeight: '600' },
});
