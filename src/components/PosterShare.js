/**
 * Share as a poster (owner 2026-12-15: "think of it like TikTok - you share a video or an image to
 * another platform and mint different words... share as a poster"). The brand poster never changes
 * (virality, brand recognition); only the words do.
 *
 *   sharePoster({ tag, title, sub, cta, message, subject })
 *
 * Opens a preview of the poster with its words, then:
 *   - "Share the poster"  -> the PICTURE (1080x1920 JPEG) to any app: WhatsApp Status, Instagram
 *                            and TikTok stories, chats. A picture can't hold a tappable link, so
 *                            the poster carries the address in its own words.
 *   - "Send as a link"    -> `message` (link last): in chats the link becomes the tappable poster
 *                            preview drawn by the server (server/share-poster.js - after the deploy).
 * Drawn on the phone by the poster renderer (components/poster: a fixed 1080 x 1920 canvas, the artwork
 * untouched as layer 1, the words in a safe-zone panel as layer 2) - no server, no data, works offline.
 * The preview IS the saved PNG, so what you see is exactly what is shared (owner 2026-12-15: the old
 * screenshot came out zoomed ~3x on phones - logo cut, words over a face).
 * Mounted once in app/_layout.js, like AskHost.
 */
import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Modal, Pressable, Share, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import * as Sharing from 'expo-sharing';
import * as Clipboard from 'expo-clipboard';
import { Ionicons } from '@expo/vector-icons';
import { BlueFill } from './brand';
import { haptic } from './ui';
import { renderPoster } from './poster/renderPoster';
import { brandFont } from '../theme';

const HOST = (process.env.EXPO_PUBLIC_SHARE_URL || 'https://skillstotech.web.app').replace(/\/$/, '').replace(/^https?:\/\//, '');
const W = 1080;
const H = 1920;

/**
 * A picture can't hold a tappable button (owner 2026-12-15: "I can't click the button to view it").
 * So "Share the poster" also COPIES a short caption with the link: pasted as the caption on WhatsApp
 * Status (or a chat), the link IS tappable there. TikTok / Instagram: the address is on the poster.
 */
const linkIn = (m) => (String(m || '').match(/https?:\/\/\S+/g) || []).pop() || '';
const captionOf = (p) => {
  const link = linkIn(p?.message);
  return link ? `${p.title} 👉 ${link}` : '';
};

let show = null;
/** Preview the poster with these words, then share it as a picture or a link. */
export function sharePoster(p) {
  haptic.tap();
  if (show) show(p);
  else if (p?.message) Share.share({ message: p.message }).catch(() => {}); // host not mounted yet
}

export function PosterShareHost() {
  const [p, setP] = useState(null);
  const [uri, setUri] = useState(null); // the rendered PNG - previewed AND shared
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const { width, height } = useWindowDimensions();
  // the preview fits the screen with room for the buttons (always exactly 9:16)
  const pw = Math.min(width - 48, ((height - 300) * W) / H, 360);
  const ph = (pw * H) / W;

  useEffect(() => {
    show = (x) => {
      setP(x);
      setUri(null);
      setFailed(false);
      setCopied(false);
      renderPoster({ ...x, host: x.host === undefined ? HOST : x.host })
        .then(setUri)
        .catch(() => setFailed(true));
    };
    return () => {
      show = null;
    };
  }, []);

  const close = () => (setP(null), setUri(null), setCopied(false));

  const sharePicture = async () => {
    if (busy || !uri) return;
    setBusy(true);
    try {
      // the caption with the tappable link, ready to paste (Status, chats)
      const caption = captionOf(p);
      if (caption) await Clipboard.setStringAsync(caption).then(() => setCopied(true)).catch(() => {});
      haptic.success?.();
      if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri, uri.endsWith('.png') ? { mimeType: 'image/png', UTI: 'public.png', dialogTitle: 'Share the poster' } : { mimeType: 'image/jpeg', UTI: 'public.jpeg', dialogTitle: 'Share the poster' });
      else await Share.share({ url: uri, message: p.message });
    } catch {
      // closed the share sheet - nothing to do
    } finally {
      setBusy(false);
    }
  };

  const shareLink = async () => {
    haptic.tap();
    try {
      await Share.share({ message: p.message, title: p.subject || p.title }, { dialogTitle: 'Send as a link', subject: p.subject });
    } catch {
      // closed the share sheet
    }
  };

  return (
    <Modal visible={!!p} transparent animationType="fade" onRequestClose={close} statusBarTranslucent>
      <View style={styles.back}>
        <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel="Close" />
        {p ? (
          <>
            {/* the preview is the very PNG that gets shared */}
            <View style={[styles.frame, { width: pw, height: ph }]}>
              {uri ? (
                <Image source={{ uri }} style={{ width: pw, height: ph }} resizeMode="contain" accessibilityLabel={`Poster: ${p.title}`} />
              ) : failed ? (
                <Text style={styles.failed}>The poster could not be made just now. You can still send it as a link.</Text>
              ) : (
                <ActivityIndicator color="#fff" />
              )}
            </View>
            <View style={[styles.actions, { width: Math.max(pw, 280) }]}>
              <Pressable onPress={sharePicture} disabled={busy || !uri} style={({ pressed }) => [styles.main, (pressed || busy || !uri) && { opacity: 0.75 }]} accessibilityRole="button">
                <BlueFill />
                <Ionicons name="image-outline" size={19} color="#fff" />
                <Text style={styles.mainText}>{uri ? 'Share the poster' : 'Making your poster…'}</Text>
              </Pressable>
              <Text style={styles.hint}>
                {copied ? 'Link copied. Paste it as your caption so people can tap it.' : captionOf(p) ? 'We copy the link for you: paste it as your caption so people can tap it.' : 'Status, stories, chats - any app'}
              </Text>
              {p.message ? (
                <Pressable onPress={shareLink} style={({ pressed }) => [styles.soft, pressed && { opacity: 0.7 }]} accessibilityRole="button">
                  <Ionicons name="link-outline" size={18} color="#fff" />
                  <Text style={styles.softText}>Send as a link</Text>
                </Pressable>
              ) : null}
              <Pressable onPress={close} style={styles.close} accessibilityRole="button">
                <Text style={styles.closeText}>Close</Text>
              </Pressable>
            </View>
          </>
        ) : null}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  back: { flex: 1, backgroundColor: 'rgba(1,4,15,0.92)', alignItems: 'center', justifyContent: 'center', paddingVertical: 24 },
  frame: { borderRadius: 18, overflow: 'hidden', backgroundColor: '#030A24', alignItems: 'center', justifyContent: 'center' },
  failed: { fontFamily: brandFont.medium, fontSize: 14, lineHeight: 20, color: 'rgba(255,255,255,0.85)', textAlign: 'center', padding: 24 },
  actions: { marginTop: 16, gap: 8 },
  main: { height: 52, borderRadius: 26, overflow: 'hidden', flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center' },
  mainText: { fontFamily: brandFont.bold, fontSize: 16, color: '#fff' },
  hint: { fontFamily: brandFont.medium, fontSize: 12, color: 'rgba(255,255,255,0.6)', textAlign: 'center' },
  soft: { height: 46, borderRadius: 23, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.12)' },
  softText: { fontFamily: brandFont.semibold, fontSize: 15, color: '#fff' },
  close: { alignItems: 'center', paddingVertical: 8 },
  closeText: { fontFamily: brandFont.medium, fontSize: 14, color: 'rgba(255,255,255,0.7)' },
});
