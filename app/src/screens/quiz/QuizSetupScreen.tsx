import React from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { RootScreenProps } from '../../navigation/types';
import { Button, ErrorBanner, IconButton, Stepper } from '../../ui/kit';
import { radius, space, type, useTokens } from '../../ui/tokens';
import { COUNT_MAX, COUNT_MIN, MAKING, NO_MATERIAL, materialLabel } from '../../viewmodels/quiz';
import { useQuizSetup } from '../../viewmodels/useQuizSetup';

/** Choosing the material and the number of questions for a quiz, then starting it. */
export function QuizSetupScreen({ navigation, route }: RootScreenProps<'QuizSetup'>) {
  const { colors } = useTokens();
  const { scope, title } = route.params;
  const setup = useQuizSetup(scope);

  async function start() {
    const quiz = await setup.start();
    if (quiz) navigation.replace('Quiz', { quiz });
  }

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <IconButton icon="close" label="Close" onPress={() => navigation.goBack()} />
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        <Text accessibilityRole="header" style={[type.largeTitle, { color: colors.text }]}>
          {title}
        </Text>
        {setup.error ? (
          <ErrorBanner message={setup.error} onRetry={setup.loaded ? start : setup.reload} />
        ) : null}

        {!setup.loaded ? (
          setup.error ? null : <ActivityIndicator style={styles.spinner} color={colors.accent} />
        ) : setup.groups.length === 0 ? (
          <Text style={[type.body, { color: colors.text2 }]}>{NO_MATERIAL}</Text>
        ) : (
          <>
            {setup.groups.map((g) => (
              <View key={g.topicId} style={styles.group}>
                <Text style={[type.section, { color: colors.text2 }]}>{g.name}</Text>
                {g.materials.map((m) => (
                  <Choice key={m.id} label={materialLabel(m)} checked={setup.chosen.has(m.id)} onPress={() => setup.toggle(m.id)} />
                ))}
              </View>
            ))}
            <View style={styles.group}>
              <Text style={[type.bodyStrong, { color: colors.text }]}>Questions</Text>
              <Stepper
                label="Questions"
                value={String(setup.count)}
                onMinus={() => setup.setCount(setup.count - 1)}
                onPlus={() => setup.setCount(setup.count + 1)}
                minusDisabled={setup.count <= COUNT_MIN}
                plusDisabled={setup.count >= COUNT_MAX}
              />
            </View>
            {setup.busy ? (
              <View style={styles.making}>
                <ActivityIndicator color={colors.accent} />
                <Text style={[type.body, { color: colors.text2 }]}>{MAKING}</Text>
              </View>
            ) : (
              <Button title="Start quiz" disabled={setup.chosen.size === 0} onPress={start} />
            )}
          </>
        )}
      </ScrollView>
    </View>
  );
}

function Choice({ label, checked, onPress }: { label: string; checked: boolean; onPress: () => void }) {
  const { colors } = useTokens();
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityState={{ checked }}
      onPress={onPress}
      style={[styles.choice, { backgroundColor: checked ? colors.accentTint : colors.bg2 }]}
    >
      <Ionicons name={checked ? 'checkbox' : 'square-outline'} size={22} color={checked ? colors.accent : colors.text3} />
      <Text style={[type.body, styles.flex, { color: colors.text }]} numberOfLines={2}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  flex: { flex: 1 },
  header: { flexDirection: 'row', paddingHorizontal: space.sm, paddingTop: space.xs },
  content: { padding: space.lg, gap: space.lg },
  spinner: { paddingVertical: space.xl },
  group: { gap: space.sm },
  choice: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 48, borderRadius: radius.md, paddingHorizontal: space.md },
  making: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 48 },
});
