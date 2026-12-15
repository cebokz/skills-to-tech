/**
 * Bottom-tab pages (the ribbon is components/TabBar.js):
 *   index     "My CV"    - your profile, or "Upload your CV"
 *   baseline  "Baseline" - what you come with
 *   goal      "Jobs"     - tech jobs that match your skills (route stays /goal);
 *             a red dot shows on the tab when new jobs come in (lib/job-alerts.js)
 *   progress  "In progress" - skills being chased, counting down to completion
 *   settings  "Settings" - account, privacy, help, log out, delete account
 * The ribbon is designed for up to 5 tabs. Free certs is a page of its own, opened from the ribbon
 * button top right (components/NewsButtons.js): give each an Ionicons "-outline" icon.
 * Add more tabs here as features are built.
 */
import { Tabs } from 'expo-router';
import TabBar from '../../../components/TabBar';
import { useJobAlerts } from '../../../lib/job-alerts';
import { colors } from '../../../theme';

export default function TabsLayout() {
  const { hasNew } = useJobAlerts();
  return (
    <Tabs tabBar={(props) => <TabBar {...props} />} screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.canvas } }}>
      <Tabs.Screen name="index" options={{ title: 'My CV', tabBarIcon: 'document-text-outline' }} />
      <Tabs.Screen name="baseline" options={{ title: 'Baseline', tabBarIcon: 'pulse-outline' }} />
      <Tabs.Screen name="goal" options={{ title: 'Jobs', tabBarIcon: 'briefcase-outline', tabBarBadge: hasNew ? '' : undefined }} />
      <Tabs.Screen name="progress" options={{ title: 'In progress', tabBarIcon: 'hourglass-outline' }} />
      <Tabs.Screen name="settings" options={{ title: 'Settings', tabBarIcon: 'settings-outline' }} />
    </Tabs>
  );
}
