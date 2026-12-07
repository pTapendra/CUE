import React from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import type { CanvasFile } from '../../api/types';
import { Button, ErrorBanner } from '../../ui/kit';
import { radius, space, type, useTokens } from '../../ui/tokens';
import {
  ALREADY_ADDED,
  fileDetails,
  LOOKING,
  NO_FILES,
  UP_TO,
} from '../../viewmodels/canvasImport';
import { useCanvasFiles } from '../../viewmodels/useCanvasFiles';

/**
 * The course's PDF and PowerPoint files in Canvas, newest first, to pick up to `max` from. Files the topic
 * already has are shown but can't be picked.
 */
export function CanvasFilesSheet({
  courseId,
  topicId,
  max,
  onPick,
  onClose,
  onOpenSettings,
}: {
  courseId: string;
  topicId: string | null;
  max: number;
  onPick: (files: CanvasFile[]) => void;
  onClose: () => void;
  /** Connecting Canvas again happens in Settings. */
  onOpenSettings?: () => void;
}) {
  const { colors } = useTokens();
  const list = useCanvasFiles(courseId, topicId, max);
  const empty = !list.loading && !list.problem && list.files.length === 0;

  return (
    <Modal
      visible
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <SafeAreaProvider>
        <SafeAreaView style={[styles.flex, { backgroundColor: colors.bg }]}>
          <ScrollView contentContainerStyle={styles.body}>
            <Text style={[type.title, { color: colors.text }]}>
              Import from Canvas
            </Text>
            {max > 1 ? (
              <Text style={[type.body, { color: colors.text2 }]}>{UP_TO}</Text>
            ) : null}

            {list.loading ? (
              <View style={styles.looking}>
                <ActivityIndicator color={colors.text2} />
                <Text style={[type.body, { color: colors.text2 }]}>
                  {LOOKING}
                </Text>
              </View>
            ) : null}
            {list.problem ? (
              <View style={styles.group}>
                <ErrorBanner
                  message={list.problem.message}
                  onRetry={
                    list.problem.action === 'retry' ? list.retry : undefined
                  }
                />
                {list.problem.action === 'settings' && onOpenSettings ? (
                  <Button
                    title="Settings"
                    variant="secondary"
                    onPress={onOpenSettings}
                  />
                ) : null}
              </View>
            ) : null}
            {empty ? (
              <Text style={[type.body, { color: colors.text2 }]}>
                {NO_FILES}
              </Text>
            ) : null}

            {list.files.map(f => (
              <FileRow
                key={f.id}
                file={f}
                checked={list.selected.includes(f.id)}
                onPress={() => list.toggle(f.id)}
              />
            ))}

            <View style={styles.actions}>
              <Button
                title="Add"
                disabled={list.selected.length === 0}
                onPress={() =>
                  onPick(
                    list.selected.map(id => list.files.find(f => f.id === id)!),
                  )
                }
              />
              <Button title="Cancel" variant="secondary" onPress={onClose} />
            </View>
          </ScrollView>
        </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  );
}

function FileRow({
  file,
  checked,
  onPress,
}: {
  file: CanvasFile;
  checked: boolean;
  onPress: () => void;
}) {
  const { colors } = useTokens();
  const added = file.alreadyAdded;
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={file.name}
      accessibilityState={{ checked, disabled: added }}
      disabled={added}
      onPress={onPress}
      style={[
        styles.row,
        { backgroundColor: checked ? colors.accentTint : colors.bg2 },
      ]}
    >
      <Ionicons
        name={
          added
            ? 'checkmark-circle-outline'
            : checked
            ? 'checkbox'
            : 'square-outline'
        }
        size={22}
        color={checked ? colors.accent : colors.text3}
      />
      <View style={styles.flex}>
        <Text
          style={[
            type.bodyStrong,
            { color: added ? colors.text2 : colors.text },
          ]}
          numberOfLines={2}
        >
          {file.name}
        </Text>
        <Text style={[type.meta, { color: colors.text2 }]}>
          {added ? ALREADY_ADDED : fileDetails(file)}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  body: { padding: space.lg, gap: space.md },
  group: { gap: space.sm },
  looking: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: 48,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: 56,
    borderRadius: radius.md,
    padding: space.md,
  },
  actions: { gap: space.sm, marginTop: space.sm },
});
