import React, { useState } from 'react';
import { Alert, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import type { Course, Material, TopicSummary } from '../../api/types';
import { Button, ErrorBanner } from '../../ui/kit';
import { radius, space, type, useTokens } from '../../ui/tokens';
import { EACH_OWN } from '../../viewmodels/canvasImport';
import { noCourseLine, NOTE_MAX, type ExamChoice } from '../../viewmodels/topics';
import { useMaterialForm } from '../../viewmodels/useMaterialForm';
import { CanvasFilesSheet } from './CanvasFilesSheet';

/**
 * Add or edit one piece of study material: its topic, a note, a slide file (PDF or PowerPoint) and the exam
 * it is for. `material` is null when adding; `topicId` presets the topic when adding from a topic. For a
 * course from Canvas, slides can also be imported from the course's files in Canvas.
 */
export function MaterialSheet({
  course,
  topics,
  exams,
  material,
  topicId,
  examId,
  onSaved,
  onDelete,
  onClose,
  onOpenSettings,
}: {
  course: Course;
  topics: Pick<TopicSummary, 'id' | 'name'>[];
  exams: ExamChoice[];
  material: Material | null;
  topicId?: string | null;
  /** Presets the exam when adding from an exam. */
  examId?: string | null;
  onSaved: (warning: string | null) => void;
  onDelete?: () => Promise<boolean>;
  onClose: () => void;
  /** Closes the sheet and opens Settings, where Canvas is connected again. */
  onOpenSettings?: () => void;
}) {
  const { colors } = useTokens();
  const [importing, setImporting] = useState(false);
  const form = useMaterialForm({ courseId: course.id, material, topicId: topicId ?? null, examId: examId ?? null, exams, onSaved });
  const newTopic = 'newName' in form.topic;

  async function save() {
    if (await form.save()) onClose();
  }

  function confirmDelete() {
    Alert.alert('Delete this material?', 'Its note and the text of its slides are removed from Cue.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: async () => (await onDelete?.()) && onClose() },
    ]);
  }

  const label = (text: string) => <Text style={[type.bodyStrong, { color: colors.text }]}>{text}</Text>;
  const input = [type.body, styles.input, { color: colors.text, backgroundColor: colors.bg2 }];

  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaProvider>
        <SafeAreaView style={[styles.flex, { backgroundColor: colors.bg }]}>
          <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
              <Text style={[type.title, { color: colors.text }]}>{material ? 'Edit material' : 'Add material'}</Text>
              {form.error ? <ErrorBanner message={form.error} /> : null}

              <View style={styles.group}>
                {label('Topic')}
                {topics.length > 0 ? (
                  <View style={styles.chips}>
                    {topics.map((t) => (
                      <Choice
                        key={t.id}
                        label={t.name}
                        selected={'topicId' in form.topic && form.topic.topicId === t.id}
                        onPress={() => form.setTopic({ topicId: t.id })}
                      />
                    ))}
                    <Choice label="New topic" selected={newTopic} onPress={() => form.setTopic({ newName: '' })} />
                  </View>
                ) : null}
                {newTopic ? (
                  <TextInput
                    accessibilityLabel="Topic name"
                    value={'newName' in form.topic ? form.topic.newName : ''}
                    onChangeText={(newName) => form.setTopic({ newName })}
                    placeholder="e.g. Design patterns"
                    placeholderTextColor={colors.text3}
                    maxLength={80}
                    style={input}
                  />
                ) : null}
              </View>

              {form.several ? (
                <View style={styles.group}>
                  {label('Note')}
                  <Text style={[type.body, { color: colors.text2 }]}>{EACH_OWN}</Text>
                </View>
              ) : (
                <View style={styles.group}>
                  {label('Note')}
                  <TextInput
                    accessibilityLabel="Note"
                    value={form.note}
                    onChangeText={form.setNote}
                    placeholder="In your own words"
                    placeholderTextColor={colors.text3}
                    multiline
                    textAlignVertical="top"
                    style={[...input, styles.note]}
                  />
                  {form.noteTooLong ? (
                    <Text style={[type.bodyStrong, { color: colors.danger }]}>{`Notes are at most ${NOTE_MAX.toLocaleString('en-US')} characters.`}</Text>
                  ) : null}
                </View>
              )}

              <View style={styles.group}>
                {label('Slides')}
                {form.several ? (
                  form.fromCanvas!.map((f) => (
                    <Text key={f.id} style={[type.body, { color: colors.text }]}>
                      {f.name}
                    </Text>
                  ))
                ) : (
                  <Text style={[type.body, { color: colors.text2 }]}>
                    {form.slideName ?? 'A PDF or PowerPoint file. Cue keeps only its text.'}
                  </Text>
                )}
                <View style={styles.chips}>
                  <Button title={form.slideName ? 'Replace file' : 'Choose file'} variant="secondary" onPress={form.choose} />
                  {course.source === 'canvas' ? (
                    <Button title="Import from Canvas" variant="secondary" onPress={() => setImporting(true)} />
                  ) : null}
                  {form.slideName || form.several ? <Button title="Remove slides" variant="plain" onPress={form.removeSlides} /> : null}
                  {form.canShowRead && form.readText === null ? (
                    <Button title="What Cue read" variant="plain" onPress={form.showRead} />
                  ) : null}
                </View>
                {form.readText !== null && form.canShowRead ? (
                  <View style={[styles.read, { backgroundColor: colors.bg2 }]}>
                    <Text style={[type.meta, { color: colors.text2 }]}>What Cue read</Text>
                    <Text selectable style={[type.body, { color: colors.text }]}>
                      {form.readText || 'No text.'}
                    </Text>
                  </View>
                ) : null}
              </View>

              {exams.length > 0 ? (
                <View style={styles.group}>
                  {label('For exam')}
                  <View style={styles.chips}>
                    <Choice label="None" selected={form.examId === null} onPress={() => form.setExamId(null)} />
                    {exams.map((e) => (
                      <Choice
                        key={e.id}
                        label={e.noCourse ? `${e.title} · No course` : e.title}
                        selected={form.examId === e.id}
                        onPress={() => form.setExamId(e.id)}
                      />
                    ))}
                  </View>
                  {form.exam?.noCourse ? <Text style={[type.body, { color: colors.text2 }]}>{noCourseLine(course)}</Text> : null}
                </View>
              ) : null}

              <View style={styles.actions}>
                {form.busyLabel ? <Text style={[type.body, { color: colors.text2 }]}>{form.busyLabel}</Text> : null}
                <Button title="Save" busy={form.busy} disabled={!form.canSave} onPress={save} />
                <Button title="Cancel" variant="secondary" onPress={onClose} />
                {material && onDelete ? <Button title="Delete" variant="danger" onPress={confirmDelete} /> : null}
              </View>
            </ScrollView>
          </KeyboardAvoidingView>
        </SafeAreaView>
      </SafeAreaProvider>
      {importing ? (
        <CanvasFilesSheet
          courseId={course.id}
          topicId={form.chosenTopicId}
          max={form.importMax}
          onPick={(files) => {
            form.pickFromCanvas(files);
            setImporting(false);
          }}
          onClose={() => setImporting(false)}
          onOpenSettings={
            onOpenSettings
              ? () => {
                  setImporting(false);
                  onOpenSettings();
                }
              : undefined
          }
        />
      ) : null}
    </Modal>
  );
}

function Choice({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  const { colors } = useTokens();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.chip, { backgroundColor: selected ? colors.accentTint : colors.bg2 }]}>
      <Text style={[type.bodyStrong, { color: selected ? colors.accent : colors.text2 }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  body: { padding: space.lg, gap: space.lg },
  group: { gap: space.sm },
  input: { minHeight: 44, borderRadius: radius.md, paddingHorizontal: space.lg },
  note: { minHeight: 140, paddingVertical: space.md },
  read: { borderRadius: radius.md, padding: space.md, gap: space.xs },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chip: { minHeight: 44, borderRadius: radius.pill, paddingHorizontal: space.lg, alignItems: 'center', justifyContent: 'center' },
  actions: { gap: space.sm, marginTop: space.sm },
});
