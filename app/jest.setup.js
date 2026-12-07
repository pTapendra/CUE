/* eslint-env jest */
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('react-native-safe-area-context', () =>
  require('react-native-safe-area-context/jest/mock').default,
);
jest.mock('react-native-webview', () => {
  const { createElement } = require('react');
  return { WebView: (p) => createElement('WebView', p) };
});
jest.mock('@react-native-community/datetimepicker', () => {
  const { createElement } = require('react');
  return {
    __esModule: true,
    default: (p) => createElement('DateTimePicker', p),
  };
});
// The real icon font loads asynchronously, which breaks under jest.
jest.mock('@expo/vector-icons', () => {
  const { createElement } = require('react');
  return { Ionicons: (p) => createElement('Ionicons', p) };
});
// The phone's notifications: tests that check them pass a FakeLocalNotifier; everywhere else they do nothing.
jest.mock('expo-notifications', () => ({
  setNotificationHandler: jest.fn(),
  getPermissionsAsync: jest.fn(async () => ({ status: 'undetermined' })),
  requestPermissionsAsync: jest.fn(async () => ({ status: 'denied' })),
  setNotificationChannelAsync: jest.fn(async () => null),
  cancelAllScheduledNotificationsAsync: jest.fn(async () => {}),
  scheduleNotificationAsync: jest.fn(async () => 'id'),
  addNotificationResponseReceivedListener: jest.fn(() => ({ remove: jest.fn() })),
  getLastNotificationResponseAsync: jest.fn(async () => null),
  clearLastNotificationResponseAsync: jest.fn(async () => {}),
  SchedulableTriggerInputTypes: { DATE: 'date' },
  AndroidImportance: { DEFAULT: 3 },
}));
