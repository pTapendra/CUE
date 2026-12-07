import React, { useState } from 'react';
import { Linking, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { friendlyMessage } from '../../api/client';
import type { ReminderSettings } from '../../api/types';
import { useReminders } from '../../notifications/RemindersProvider';
import { DateTimeField, ripple } from '../../ui/kit';
import { space, type, useTokens } from '../../ui/tokens';
import { isoToTime, timeToIso } from '../../viewmodels/useStudyTimes';

export const SAME_QUIET_HOURS = 'Quiet hours must start and end at different times.';
export const PHONE_NOTIFICATIONS_OFF = 'Phone notifications are off for Cue.';

/** The rows of Settings → Reminders (R4, N2): the switch, quiet hours, the daily limit, and the phone's permission. */
export function RemindersSection() {
  const { colors } = useTokens();
  const reminders = useReminders();
  const settings = reminders.settings;
  const [error, setError] = useState<string | null>(null);

  async function save(change: Partial<Pick<ReminderSettings, 'enabled' | 'quietStart' | 'quietEnd'>>) {
    if (!settings) return;
    const next = { enabled: settings.enabled, quietStart: settings.quietStart, quietEnd: settings.quietEnd, ...change };
    if (next.quietStart === next.quietEnd) {
      setError(SAME_QUIET_HOURS);
      return;
    }
    setError(null);
    try {
      await reminders.saveSettings(next);
    } catch (err) {
      setError(friendlyMessage(err));
    }
  }

  return (
    <>
      <View style={[styles.row, { borderBottomColor: colors.line }]}>
        <Text style={[type.body, styles.grow, { color: colors.text }]}>Reminders</Text>
        <Switch
          accessibilityLabel="Reminders"
          value={settings?.enabled ?? false}
          disabled={!settings}
          onValueChange={(enabled) => save({ enabled })}
          trackColor={{ true: colors.accent }}
        />
      </View>
      {settings?.enabled ? (
        <View style={[styles.block, { borderBottomColor: colors.line }]}>
          <View style={styles.times}>
            <Text style={[type.body, styles.grow, { color: colors.text }]}>Quiet hours</Text>
            <DateTimeField
              label="Quiet hours start"
              mode="time"
              value={timeToIso(settings.quietStart)}
              onChange={(iso) => iso && save({ quietStart: isoToTime(iso) })}
            />
            <Text style={[type.body, { color: colors.text2 }]}>to</Text>
            <DateTimeField
              label="Quiet hours end"
              mode="time"
              value={timeToIso(settings.quietEnd)}
              onChange={(iso) => iso && save({ quietEnd: isoToTime(iso) })}
            />
          </View>
          {error ? <Text style={[type.meta, { color: colors.danger }]}>{error}</Text> : null}
          <Text style={[type.meta, { color: colors.text2 }]}>
            {`At most ${settings.maxPerDay} reminders a day. Those that don't fit wait in the inbox.`}
          </Text>
        </View>
      ) : error ? (
        <Text style={[type.meta, styles.block, { color: colors.danger }]}>{error}</Text>
      ) : null}
      {reminders.permission === 'denied' ? (
        <View style={[styles.block, { borderBottomColor: colors.line }]}>
          <Text style={[type.body, { color: colors.text2 }]}>{PHONE_NOTIFICATIONS_OFF}</Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              Linking.openSettings().catch(() => {});
            }}
            android_ripple={ripple(colors.accent)}
            style={styles.action}
          >
            <Text style={[type.bodyStrong, { color: colors.accent }]}>Open phone settings</Text>
          </Pressable>
        </View>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 44, flexDirection: 'row', alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth },
  grow: { flex: 1 },
  block: { gap: space.xs, paddingVertical: space.sm, borderBottomWidth: StyleSheet.hairlineWidth },
  times: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  action: { minHeight: 44, justifyContent: 'center' },
});
