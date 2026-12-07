import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import type { ItemStatus, Reminder } from '../../api/types';
import { dayLabel, timeLabel } from '../../dates';
import { Button, ErrorBanner } from '../../ui/kit';
import { radius, space, type, useTokens } from '../../ui/tokens';
import { STATUSES } from './ItemSheet';

/**
 * "How did it go?": asked once after a study block ends (R4). Choosing a status sets the item's status; Later
 * closes the sheet and leaves the follow-up in the inbox.
 */
export function FollowUpSheet({
  reminder,
  busy,
  error,
  onAnswer,
  onLater,
}: {
  reminder: Reminder;
  busy: boolean;
  error: string | null;
  onAnswer: (status: ItemStatus) => void;
  onLater: () => void;
}) {
  const { colors } = useTokens();
  const start = new Date(reminder.blockStartsAt);
  const end = new Date(reminder.blockEndsAt);
  const current = STATUSES.find((s) => s.value === reminder.itemStatus);

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onLater}>
      <SafeAreaProvider>
        <Pressable accessibilityRole="button" accessibilityLabel="Close" style={styles.backdrop} onPress={onLater} />
        <SafeAreaView
          edges={['bottom', 'left', 'right']}
          style={[styles.sheet, { backgroundColor: colors.bg, borderColor: colors.line }]}
        >
          <ScrollView contentContainerStyle={styles.body}>
            <View style={[styles.grab, { backgroundColor: colors.line }]} />
            {error ? <ErrorBanner message={error} /> : null}
            <Text accessibilityRole="header" style={[type.title, { color: colors.text }]}>
              How did it go?
            </Text>
            <Text style={[type.bodyStrong, { color: colors.text }]}>{reminder.itemTitle}</Text>
            {reminder.courseName ? <Text style={[type.body, { color: colors.text2 }]}>{reminder.courseName}</Text> : null}
            <Text style={[type.body, { color: colors.text2 }]}>
              {`${dayLabel(start)} · ${timeLabel(start)}–${timeLabel(end)}`}
            </Text>
            {current ? <Text style={[type.meta, { color: colors.text2 }]}>{`Now: ${current.label}`}</Text> : null}
            <View style={styles.choices}>
              {STATUSES.map((s) => (
                <Button
                  key={s.value}
                  title={s.label}
                  variant={s.value === reminder.itemStatus ? 'primary' : 'secondary'}
                  icon={s.value === reminder.itemStatus ? 'checkmark' : undefined}
                  disabled={busy}
                  onPress={() => onAnswer(s.value)}
                />
              ))}
            </View>
            <Button title="Later" variant="plain" disabled={busy} onPress={onLater} />
          </ScrollView>
        </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: { maxHeight: '75%', borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, borderTopWidth: 1 },
  body: { padding: space.lg, gap: space.sm },
  grab: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, marginBottom: space.xs },
  choices: { gap: space.sm, marginTop: space.xs },
});
