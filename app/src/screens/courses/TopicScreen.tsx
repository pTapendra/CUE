import React, { useEffect, useState } from 'react';
import { Alert, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { Material } from '../../api/types';
import type { RootScreenProps } from '../../navigation/types';
import { Button, Card, ErrorBanner, IconButton, ProfileButton, useToast } from '../../ui/kit';
import { radius, space, type, useTokens } from '../../ui/tokens';
import { examChoices, LITTLE_TEXT, materialLines, notePreview } from '../../viewmodels/topics';
import { useOverview } from '../../viewmodels/useOverview';
import { useTopic } from '../../viewmodels/useTopic';
import { useTopics } from '../../viewmodels/useTopics';
import { MaterialSheet } from '../sheets/MaterialSheet';

/** One topic: its material as cards, to add, edit and delete; the topic can be renamed or deleted. */
export function TopicScreen({ navigation, route }: RootScreenProps<'Topic'>) {
  const { colors } = useTokens();
  const toast = useToast();
  const { topicId, courseId } = route.params;
  const topic = useTopic(topicId);
  const { topics, reload: reloadTopics } = useTopics(courseId);
  const { overview, courses } = useOverview();
  const [sheet, setSheet] = useState<{ material: Material | null } | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);

  const course = courses.find((c) => c.id === courseId) ?? null;
  const items = overview ? [...overview.items, ...overview.undated] : [];

  // A deleted topic has nothing left to show.
  useEffect(() => {
    if (topic.gone) navigation.goBack();
  }, [topic.gone, navigation]);

  async function saveName() {
    if (renaming !== null && (await topic.rename(renaming.trim()))) setRenaming(null);
  }

  function confirmDelete() {
    Alert.alert(`Delete ${topic.topic?.name ?? 'this topic'}?`, 'Its notes and the text of its slides are removed from Cue.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => topic.deleteTopic() },
    ]);
  }

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <IconButton icon={Platform.OS === 'ios' ? 'chevron-back' : 'arrow-back'} label="Back" onPress={() => navigation.goBack()} />
        <View style={styles.end}>
          <ProfileButton onPress={() => navigation.navigate('Settings')} />
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {topic.error ? <ErrorBanner message={topic.error} onRetry={topic.reload} /> : null}
        {renaming === null ? (
          <Text accessibilityRole="header" style={[type.largeTitle, { color: colors.text }]}>
            {topic.topic?.name ?? ''}
          </Text>
        ) : (
          <View style={styles.rename}>
            <TextInput
              accessibilityLabel="Topic name"
              value={renaming}
              onChangeText={setRenaming}
              placeholder="Topic name"
              placeholderTextColor={colors.text3}
              maxLength={80}
              autoFocus
              style={[type.body, styles.input, { color: colors.text, backgroundColor: colors.bg2 }]}
            />
            <View style={styles.row}>
              <Button title="Save name" disabled={renaming.trim().length === 0} onPress={saveName} />
              <Button title="Cancel" variant="secondary" onPress={() => setRenaming(null)} />
            </View>
          </View>
        )}
        {topic.topic && renaming === null ? (
          <View style={styles.row}>
            <Button title="Rename" variant="plain" onPress={() => setRenaming(topic.topic!.name)} />
            <Button title="Delete topic" variant="plain" onPress={confirmDelete} />
          </View>
        ) : null}

        {topic.materials.map((m) => {
          const { heading, details } = materialLines(m);
          return (
            <Card key={m.id} onPress={() => setSheet({ material: m })}>
              <View style={styles.card}>
                <Text style={[type.bodyStrong, { color: colors.text }]}>{heading}</Text>
                {m.note && m.slideName ? <Text style={[type.body, { color: colors.text2 }]}>{notePreview(m.note)}</Text> : null}
                {m.note && !m.slideName ? <Text style={[type.body, { color: colors.text }]}>{notePreview(m.note)}</Text> : null}
                {details.length > 0 ? <Text style={[type.meta, { color: colors.text2 }]}>{details.join(' · ')}</Text> : null}
                {m.littleText ? <Text style={[type.meta, { color: colors.warn }]}>{LITTLE_TEXT}</Text> : null}
              </View>
            </Card>
          );
        })}

        {course ? <Button title="Add material" variant="secondary" onPress={() => setSheet({ material: null })} /> : null}
        {topic.topic && topic.materials.length > 0 ? (
          <Button
            title="Quiz me on this topic"
            variant="secondary"
            onPress={() =>
              navigation.navigate('QuizSetup', { scope: { kind: 'topic', courseId, topicId }, title: `Quiz on ${topic.topic!.name}` })
            }
          />
        ) : null}
      </ScrollView>

      {sheet && course ? (
        <MaterialSheet
          course={course}
          topics={topics ?? (topic.topic ? [topic.topic] : [])}
          exams={examChoices(items, courseId, new Date(), sheet.material?.examId ?? null)}
          material={sheet.material}
          topicId={topicId}
          onSaved={(warning) => {
            if (warning) toast.show(warning);
            topic.reload();
            reloadTopics();
          }}
          onDelete={sheet.material ? () => topic.deleteMaterial(sheet.material!.id) : undefined}
          onClose={() => setSheet(null)}
          onOpenSettings={() => {
            setSheet(null);
            navigation.navigate('Settings');
          }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.sm, paddingTop: space.xs },
  end: { marginLeft: 'auto' },
  content: { padding: space.lg, gap: space.md },
  card: { gap: space.xs },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  rename: { gap: space.sm },
  input: { minHeight: 44, borderRadius: radius.md, paddingHorizontal: space.lg },
});
