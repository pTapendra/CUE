import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { useApi } from '../../api/ApiContext';
import { BAD_ADDRESS, normalizeServerUrl, problemText } from '../../serverAddress';
import { Button } from '../../ui/kit';
import { radius, space, type, useTokens } from '../../ui/tokens';

export const ADDRESS_PLACEHOLDER = 'http://192.168.1.20:3000';

/**
 * A field for another server address, with Test connection. Only an address where Cue's server answers is passed
 * to `onConnected`; otherwise it says why that one failed.
 */
export function ServerAddressForm({ onConnected }: { onConnected: (url: string) => Promise<void> | void }) {
  const api = useApi();
  const { colors } = useTokens();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function test() {
    const url = normalizeServerUrl(text);
    if (!url) {
      setError(BAD_ADDRESS);
      return;
    }
    setBusy(true);
    setError(null);
    const problem = await api.checkServer(url);
    if (problem) {
      setBusy(false);
      setError(`${url}: ${problemText(problem)}`);
      return;
    }
    await onConnected(url);
  }

  return (
    <View style={styles.form}>
      <Text style={[type.bodyStrong, { color: colors.text }]}>Server address</Text>
      <TextInput
        accessibilityLabel="Server address"
        value={text}
        onChangeText={(t) => {
          setText(t);
          setError(null);
        }}
        placeholder={ADDRESS_PLACEHOLDER}
        placeholderTextColor={colors.text3}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
        returnKeyType="go"
        onSubmitEditing={test}
        style={[type.body, styles.input, { color: colors.text, borderColor: colors.line, backgroundColor: colors.bg }]}
      />
      <Text style={[type.meta, { color: colors.text2 }]}>
        The computer's address with port 3000, or the https address of a tunnel.
      </Text>
      {error ? <Text style={[type.meta, { color: colors.danger }]}>{error}</Text> : null}
      <Button title="Test connection" variant="secondary" busy={busy} disabled={text.trim() === ''} onPress={test} />
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: space.xs },
  input: { minHeight: 44, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: space.md },
});
