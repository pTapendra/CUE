import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { RootScreenProps } from '../../navigation/types';
import { Button, ErrorBanner, IconButton } from '../../ui/kit';
import { radius, space, type, useTokens } from '../../ui/tokens';
import { FLAG_REASONS, OFFLINE_NOTE, TRIMMED_NOTE, progressLabel, resultLines } from '../../viewmodels/quiz';
import { useQuiz } from '../../viewmodels/useQuiz';

/** A quiz, one question at a time, with feedback after each answer; then the score per topic. */
export function QuizScreen({ navigation, route }: RootScreenProps<'Quiz'>) {
  const { colors } = useTokens();
  const { quiz } = route.params;
  const run = useQuiz(quiz);
  const q = run.question;

  const header = (
    <View style={styles.header}>
      <IconButton icon="close" label="Close" onPress={() => navigation.goBack()} />
    </View>
  );

  if (run.result) {
    const { score, topics } = resultLines(run.result);
    return (
      <View style={styles.screen}>
        {header}
        <ScrollView contentContainerStyle={styles.content}>
          <Text accessibilityRole="header" style={[type.largeTitle, { color: colors.text }]}>
            {score}
          </Text>
          {topics.map((t) => (
            <View key={t.name} style={[styles.row, { borderColor: colors.line }]}>
              <Text style={[type.bodyStrong, styles.flex, { color: colors.text }]}>{t.name}</Text>
              <Text style={[type.body, { color: colors.text2 }]}>{t.line}</Text>
            </View>
          ))}
          <Button title="Done" onPress={() => navigation.goBack()} />
        </ScrollView>
      </View>
    );
  }

  if (!q) return <View style={styles.screen}>{header}</View>;
  const marked = run.marked;

  return (
    <View style={styles.screen}>
      {header}
      <ScrollView contentContainerStyle={styles.content}>
        {quiz.generator === 'offline' ? <Text style={[type.meta, { color: colors.text2 }]}>{OFFLINE_NOTE}</Text> : null}
        {quiz.trimmed ? <Text style={[type.meta, { color: colors.text2 }]}>{TRIMMED_NOTE}</Text> : null}
        <Text style={[type.meta, { color: colors.text2 }]}>{progressLabel(q.position, run.total)}</Text>
        <Text accessibilityRole="header" style={[type.title, { color: colors.text }]}>
          {q.prompt}
        </Text>
        {run.error ? <ErrorBanner message={run.error} /> : null}

        <View style={styles.options}>
          {q.options.map((option, i) => {
            const right = marked !== null && i === marked.correctIndex;
            const wrongPick = marked !== null && i === run.chosen && !marked.correct;
            const bg = right ? colors.okTint : wrongPick ? colors.dangerTint : i === run.chosen ? colors.accentTint : colors.bg2;
            return (
              <Pressable
                key={i}
                accessibilityRole="button"
                accessibilityLabel={option}
                accessibilityState={{ disabled: marked !== null || run.busy, selected: i === run.chosen }}
                disabled={marked !== null || run.busy}
                onPress={() => run.answer(i)}
                style={[styles.option, { backgroundColor: bg }]}
              >
                <Text style={[type.body, styles.flex, { color: colors.text }]}>{option}</Text>
                {right ? <Ionicons name="checkmark-circle" size={22} color={colors.ok} /> : null}
                {wrongPick ? <Ionicons name="close-circle" size={22} color={colors.danger} /> : null}
              </Pressable>
            );
          })}
        </View>

        {marked ? (
          <View style={styles.feedback}>
            <Text style={[type.title, { color: marked.correct ? colors.ok : colors.danger }]}>{marked.correct ? 'Right' : 'Not quite'}</Text>
            <Text style={[type.body, { color: colors.text }]}>{marked.explanation}</Text>
            <View style={[styles.quote, { backgroundColor: colors.bg2 }]}>
              <Text style={[type.meta, { color: colors.text2 }]}>{`From your material · ${marked.topicName}`}</Text>
              <Text selectable style={[type.body, { color: colors.text }]}>
                {marked.quote}
              </Text>
            </View>
          </View>
        ) : null}

        <View style={styles.actions}>
          {marked ? <Button title={run.last ? 'See results' : 'Next'} busy={run.busy} onPress={run.next} /> : null}
          {run.flagged ? (
            <Text style={[type.body, { color: colors.text2 }]}>Flagged. This question won't count.</Text>
          ) : run.choosingReason ? (
            <View style={styles.reasons}>
              <Text style={[type.bodyStrong, { color: colors.text }]}>What's wrong with it?</Text>
              {FLAG_REASONS.map((r) => (
                <Button key={r.value} title={r.label} variant="secondary" busy={run.busy} onPress={() => run.flag(r.value)} />
              ))}
              <Button title="Flag without a reason" variant="plain" busy={run.busy} onPress={() => run.flag(null)} />
              <Button title="Cancel" variant="plain" onPress={run.cancelFlag} />
            </View>
          ) : (
            <Button title="Flag this question" variant="plain" onPress={run.startFlag} />
          )}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  flex: { flex: 1 },
  header: { flexDirection: 'row', paddingHorizontal: space.sm, paddingTop: space.xs },
  content: { padding: space.lg, gap: space.md },
  options: { gap: space.sm },
  option: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 52, borderRadius: radius.md, paddingHorizontal: space.lg, paddingVertical: space.md },
  feedback: { gap: space.sm },
  reasons: { gap: space.sm },
  quote: { borderRadius: radius.md, padding: space.md, gap: space.xs },
  actions: { gap: space.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm, borderBottomWidth: StyleSheet.hairlineWidth },
});
