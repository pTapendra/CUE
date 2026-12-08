import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useServerAddress } from '../../api/ServerAddressContext';
import { ripple } from '../../ui/kit';
import { space, type, useTokens } from '../../ui/tokens';
import { ServerAddressForm } from '../server/ServerAddressForm';

/** Settings → Cue server: the address in use, a field for another one, and Reset to automatic. */
export function ServerSection() {
  const { colors } = useTokens();
  const server = useServerAddress();
  return (
    <>
      <View style={[styles.block, { borderBottomColor: colors.line }]}>
        <Text style={[type.body, { color: colors.text }]}>{server.url}</Text>
        <Text style={[type.meta, { color: colors.text2 }]}>
          {server.overridden ? 'Typed on this phone' : 'Automatic: the computer that serves the app'}
        </Text>
      </View>
      <View style={[styles.block, { borderBottomColor: colors.line }]}>
        <ServerAddressForm onConnected={(url) => server.change(url)} />
      </View>
      {server.overridden ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => server.change(null)}
          android_ripple={ripple(colors.accent)}
          style={[styles.action, { borderBottomColor: colors.line }]}
        >
          <Text style={[type.bodyStrong, { color: colors.accent }]}>Reset to automatic</Text>
        </Pressable>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  block: { gap: space.xs, paddingVertical: space.sm, borderBottomWidth: StyleSheet.hairlineWidth },
  action: { minHeight: 44, justifyContent: 'center', paddingVertical: space.sm, borderBottomWidth: StyleSheet.hairlineWidth },
});
