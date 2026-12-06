/**
 * Navigation helpers (owner 2026-12-05: "simple things like navigation must
 * be perfect").
 *
 *   go(href)          open a screen - a quick double tap opens it ONCE
 *   back(fallback)    back; if there is nothing to go back to (opened from a
 *                     link, or after a reload) go to `fallback` instead of
 *                     doing nothing
 *   useTabTop(name, ref)  tap the tab you're already on -> scroll to the top
 *                         (as on iPhone). TabBar calls tabTop(name).
 */
import { useEffect } from 'react';
import { router } from 'expo-router';

let last = 0;
export function go(href) {
  const now = Date.now();
  if (now - last < 700) return;
  last = now;
  router.push(href);
}

export function back(fallback = '/') {
  if (router.canGoBack()) router.back();
  else router.replace(fallback);
}

const tops = {};
export function tabTop(name) {
  tops[name]?.();
}
export function useTabTop(name, ref) {
  useEffect(() => {
    tops[name] = () => ref.current?.scrollTo?.({ y: 0, animated: true });
    return () => {
      delete tops[name];
    };
  }, [name, ref]);
}
