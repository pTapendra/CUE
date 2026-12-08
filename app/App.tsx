import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, AppState, StatusBar, StyleSheet, Text } from 'react-native';
import { initialWindowMetrics, SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { ApiProvider } from './src/api/ApiContext';
import { ApiClient, friendlyMessage } from './src/api/client';
import { ServerAddressContext, type ServerAddress } from './src/api/ServerAddressContext';
import { isExpoTunnel, SERVER_URL } from './src/config';
import { RootNavigator } from './src/navigation/RootNavigator';
import type { Startup } from './src/navigation/startup';
import { ExpoLocalNotifier } from './src/notifications/ExpoLocalNotifier';
import type { LocalNotifier } from './src/notifications/LocalNotifier';
import { RemindersProvider } from './src/notifications/RemindersProvider';
import { getOnboarded } from './src/prefs';
import { ServerProblemScreen } from './src/screens/server/ServerProblemScreen';
import { loadServerOverride, saveServerOverride, type ServerProblem } from './src/serverAddress';
import { syncTimeZone } from './src/timeZone';
import { Button, ToastProvider, useToast } from './src/ui/kit';
import { space, type, useTokens } from './src/ui/tokens';

type Started = { initialRoute: 'Welcome' | 'Tabs'; startup: Startup };

export default function App({ client, notifier }: { client?: ApiClient; notifier?: LocalNotifier }) {
  const api = useMemo(() => client ?? new ApiClient(SERVER_URL, AsyncStorage), [client]);
  const phone = useMemo(() => notifier ?? new ExpoLocalNotifier(), [notifier]);
  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      <ApiProvider client={api}>
        <ToastProvider>
          <Root api={api} notifier={phone} />
        </ToastProvider>
      </ApiProvider>
    </SafeAreaProvider>
  );
}

function Root({ api, notifier }: { api: ApiClient; notifier: LocalNotifier }) {
  const { colors, dark } = useTokens();
  const [started, setStarted] = useState<Started | null>(null);
  const [startError, setStartError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [serverProblem, setServerProblem] = useState<{ tried: string; problem: ServerProblem } | null>(null);
  const [overridden, setOverridden] = useState(false);
  const toast = useToast();

  const restart = useCallback(() => {
    setStarted(null);
    setStartError(null);
    setServerProblem(null);
    setAttempt((a) => a + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      // An address typed on this phone wins over the automatic one. Then check the server is there, and say why
      // not if it isn't, before anything else.
      const override = await loadServerOverride(api.store);
      if (cancelled) return;
      api.useServer(override);
      setOverridden(override !== null);
      const problem = await api.checkServer();
      if (cancelled) return;
      if (problem) {
        setServerProblem({ tried: api.serverUrl, problem });
        return;
      }
      try {
        await api.ensureAccount();
        syncTimeZone(api); // not awaited: a slow server never holds up startup (and it never fails)
        const [status, onboarded] = await Promise.all([api.getConnection(), getOnboarded(api.store)]);
        if (cancelled) return;
        setStarted({
          // Welcome until the student connects Canvas or skips it (once; disconnecting later doesn't bring it back).
          initialRoute: status.connected || onboarded ? 'Tabs' : 'Welcome',
          startup: { loginAvailable: status.loginAvailable, canvasUrl: status.baseUrl, linked: status.linked },
        });
      } catch (err) {
        if (!cancelled) setStartError(friendlyMessage(err));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [api, attempt]);

  const changeServer = useCallback(
    async (url: string | null) => {
      await saveServerOverride(api.store, url);
      api.useServer(url);
      toast.show(url ? `Cue now uses ${url}.` : `Cue now uses the automatic address, ${api.automaticUrl}.`);
      restart();
    },
    [api, toast, restart],
  );

  // Made again each time Root renders, which is after every start, when the client's address may have changed.
  const server: ServerAddress = { url: api.serverUrl, automaticUrl: api.automaticUrl, overridden, change: changeServer };

  // The phone may be in another time zone when the student comes back to the app, whichever screen
  // is open: tell the server, which re-plans (screens with study blocks load again; see onTimeZoneSaved).
  // Only once start-up has made the account and sent the zone the first time.
  const ready = started !== null;
  useEffect(() => {
    if (!ready) return;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') syncTimeZone(api);
    });
    return () => subscription.remove();
  }, [api, ready]);

  return (
    <>
      <StatusBar barStyle={dark ? 'light-content' : 'dark-content'} />
      {started ? (
        <ServerAddressContext.Provider value={server}>
          <RemindersProvider notifier={notifier}>
            <RootNavigator initialRouteName={started.initialRoute} startup={started.startup} />
          </RemindersProvider>
        </ServerAddressContext.Provider>
      ) : serverProblem ? (
        <ServerAddressContext.Provider value={server}>
          <ServerProblemScreen
            tried={serverProblem.tried}
            problem={serverProblem.problem}
            tunnel={!overridden && isExpoTunnel()}
            onRetry={restart}
            onUse={(url) => changeServer(url)}
          />
        </ServerAddressContext.Provider>
      ) : (
        <SafeAreaView style={[styles.center, { backgroundColor: colors.bg }]}>
          {startError ? (
            <>
              <Text style={[type.body, styles.message, { color: colors.text }]}>{startError}</Text>
              <Button
                title="Try again"
                onPress={() => {
                  setStartError(null);
                  setAttempt((a) => a + 1);
                }}
              />
            </>
          ) : (
            <ActivityIndicator color={colors.accent} />
          )}
        </SafeAreaView>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: space.xl,
  },
  message: { textAlign: 'center', marginBottom: space.lg },
});
