/**
 * Root layout.
 * - Loads the brand font (Plus Jakarta Sans) while the cinematic intro plays.
 * - Plays the intro (SplashIntro) once per launch, on top of the app.
 * - Routes: logged-out users only see the (auth) screens, logged-in users only
 *   see the (app) screens. Stack.Protected switches automatically on login/out.
 *   job/[id] (a shared job link) and invite/[code] (an accountability-
 *   partner invite) are open to both.
 */
import { useState } from 'react';
import { View } from 'react-native';
import { AskHost } from '../components/Ask'; // the app's own pop-up card (components/Ask)
import { PosterShareHost } from '../components/PosterShare'; // share as the brand poster
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import {
  useFonts,
  PlusJakartaSans_300Light,
  PlusJakartaSans_400Regular,
  PlusJakartaSans_500Medium,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
  PlusJakartaSans_800ExtraBold,
} from '@expo-google-fonts/plus-jakarta-sans';
import { AuthProvider, useAuth } from '../lib/auth-context';
import SplashIntro from '../components/SplashIntro';
import { colors } from '../theme';

// Keep the native (static) splash up until our animated intro is drawn.
SplashScreen.preventAutoHideAsync().catch(() => {});

function Routes() {
  const { user, ready } = useAuth();
  if (!ready) return <View style={{ flex: 1, backgroundColor: colors.bg }} />;

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: colors.bg },
        animation: 'fade',
      }}
    >
      <Stack.Protected guard={!user}>
        <Stack.Screen name="(auth)" />
      </Stack.Protected>
      <Stack.Protected guard={!!user}>
        <Stack.Screen name="(app)" />
      </Stack.Protected>
      {/* a shared job: open to everyone, signed in or not (job/[id].js) */}
      <Stack.Screen name="job/[id]" />
      {/* an accountability-partner invite: open to everyone (invite/[code].js) */}
      <Stack.Screen name="invite/[code]" />
    </Stack>
  );
}

export default function RootLayout() {
  const [introDone, setIntroDone] = useState(false);
  const [fontsLoaded, fontError] = useFonts({
    PlusJakartaSans_300Light,
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
    PlusJakartaSans_800ExtraBold,
  });
  const fontsReady = fontsLoaded || !!fontError;

  return (
    <AuthProvider>
      <StatusBar style={introDone ? 'dark' : 'light'} />
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        {fontsReady ? <Routes /> : null}
        {fontsReady ? <AskHost /> : null}
        {fontsReady ? <PosterShareHost /> : null}
        {!introDone && <SplashIntro onReady={() => SplashScreen.hideAsync().catch(() => {})} onFinish={() => setIntroDone(true)} />}
      </View>
    </AuthProvider>
  );
}
