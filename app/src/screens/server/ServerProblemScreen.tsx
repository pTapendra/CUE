import React from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { problemText, TUNNEL_HINT, type ServerProblem } from '../../serverAddress';
import { Button } from '../../ui/kit';
import { space, type, useTokens } from '../../ui/tokens';
import { ServerAddressForm } from './ServerAddressForm';

export const CANNOT_REACH = 'Cannot reach the Cue server';

/**
 * Shown at start-up when the Cue server doesn't answer: the address tried, why it failed, and a field for another
 * address. (Expo's own "Could not connect to development server" is a different problem: the app itself didn't load.)
 */
export function ServerProblemScreen({
  tried,
  problem,
  tunnel,
  onRetry,
  onUse,
}: {
  tried: string;
  problem: ServerProblem;
  /** Expo runs through a tunnel, so the automatic address can't work. */
  tunnel: boolean;
  onRetry: () => void;
  onUse: (url: string) => Promise<void>;
}) {
  const { colors } = useTokens();
  return (
    <SafeAreaView style={[styles.root, { backgroundColor: colors.bg }]}>
      <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          <Text accessibilityRole="header" style={[type.title, { color: colors.text }]}>
            {CANNOT_REACH}
          </Text>
          <Text style={[type.bodyStrong, { color: colors.text }]}>{`Tried: ${tried}`}</Text>
          <Text style={[type.body, { color: colors.text2 }]}>{problemText(problem)}</Text>
          {tunnel ? <Text style={[type.body, { color: colors.text2 }]}>{TUNNEL_HINT}</Text> : null}
          <Text style={[type.meta, { color: colors.text2 }]}>
            {`To check from the phone, open ${tried}/health in its browser. Cue's server shows {"ok":true,"service":"cue"}.`}
          </Text>
          <Button title="Try again" onPress={onRetry} />
          <View style={[styles.rule, { backgroundColor: colors.line }]} />
          <Text style={[type.bodyStrong, { color: colors.text }]}>Or use another address</Text>
          <ServerAddressForm onConnected={onUse} />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  body: { padding: space.xl, gap: space.md },
  rule: { height: StyleSheet.hairlineWidth, marginVertical: space.sm },
});
