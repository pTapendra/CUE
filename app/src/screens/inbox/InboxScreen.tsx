import React from 'react';
import { Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { RootScreenProps } from '../../navigation/types';
import { heldLabel, reminderText } from '../../notifications/reminderText';
import { tapOf, useReminders } from '../../notifications/RemindersProvider';
import { Button, IconButton, ListRow } from '../../ui/kit';
import { space, type, useTokens } from '../../ui/tokens';
import { inboxWhen } from '../../viewmodels/inbox';

/**
 * Reminders whose time has come, newest first: the ones the phone showed and the ones held back (quiet hours,
 * 4 a day, or reminders off), so none is lost. A row does what tapping its notification does.
 */
export function InboxScreen({ navigation }: RootScreenProps<'Inbox'>) {
  const { colors } = useTokens();
  const reminders = useReminders();
  const now = new Date();

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <IconButton icon={Platform.OS === 'ios' ? 'chevron-back' : 'arrow-back'} label="Back" onPress={() => navigation.goBack()} />
      </View>
      <ScrollView contentContainerStyle={styles.body}>
        <Text accessibilityRole="header" style={[type.largeTitle, { color: colors.text }]}>
          Reminders
        </Text>
        {reminders.inbox.length === 0 ? (
          <Text style={[type.body, { color: colors.text2 }]}>No reminders.</Text>
        ) : (
          reminders.inbox.map((r) => {
            const text = reminderText(r);
            const held = heldLabel(r.held);
            return (
              <View key={r.id} style={[styles.row, { borderColor: colors.line }]}>
                <ListRow
                  title={r.kind === 'follow_up' ? `How did it go? ${r.itemTitle}` : text.title}
                  meta={inboxWhen(r, now)}
                  onPress={() => {
                    if (r.kind === 'start') navigation.goBack();
                    reminders.open(tapOf(r));
                  }}
                />
                <View style={styles.footer}>
                  {held ? <Text style={[type.meta, styles.held, { color: colors.text2 }]}>{held}</Text> : <View style={styles.held} />}
                  <Button title="Dismiss" variant="plain" onPress={() => reminders.dismiss(r.id)} />
                </View>
              </View>
            );
          })
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { paddingHorizontal: space.sm, paddingTop: space.xs },
  body: { padding: space.lg, gap: space.md },
  row: { borderBottomWidth: StyleSheet.hairlineWidth, paddingBottom: space.sm },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.lg },
  held: { flex: 1 },
});
