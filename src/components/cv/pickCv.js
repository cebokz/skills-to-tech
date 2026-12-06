/**
 * Choosing a CV.
 *   pickCv()     file picker: PDF, Word (.docx), plain text or an image
 *   photoCv()    camera: take a photo of a printed CV (read with OCR on the server)
 * Both return an asset { uri, name, mimeType, size, file?, base64? } or null if cancelled.
 *
 * Why expo-file-system's picker: in Expo Go, expo-document-picker copies the
 * file into a cache folder that expo-file-system is NOT allowed to read
 * ("Missing 'READ' permission"). File.pickFileAsync returns a File that comes
 * with read permission. expo-document-picker WITHOUT copying (a content:// URI)
 * is kept as a fallback.
 */
import { File } from 'expo-file-system';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';

const TYPES = ['application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'text/plain', 'image/jpeg', 'image/png'];
const OK_EXT = /\.(pdf|docx|txt|jpe?g|png)$/i;
const MAX = 10 * 1024 * 1024;

function check(asset) {
  const name = asset.name || '';
  if (!OK_EXT.test(name) && !TYPES.includes(asset.mimeType)) {
    throw new Error(
      /\.doc$/i.test(name) ? 'Old .doc files are not supported - please save it as .docx or PDF.' : 'Please choose a PDF, Word (.docx), text file or photo.',
    );
  }
  if (asset.size && asset.size > MAX) throw new Error('That file is over 10 MB.');
  return asset;
}

export async function pickCv() {
  let picked;
  try {
    picked = await File.pickFileAsync({ mimeTypes: TYPES });
  } catch (e) {
    console.warn('[pickCv] File.pickFileAsync unavailable, using DocumentPicker:', e?.message || e);
    const res = await DocumentPicker.getDocumentAsync({ type: TYPES, copyToCacheDirectory: false, multiple: false });
    if (res.canceled || !res.assets?.length) return null;
    return check(res.assets[0]);
  }
  if (!picked || picked.canceled || !picked.result) return null;
  const file = Array.isArray(picked.result) ? picked.result[0] : picked.result;
  return check({ uri: file.uri, name: file.name, mimeType: file.type, size: file.size, file });
}

export async function photoCv() {
  const perm = await ImagePicker.requestCameraPermissionsAsync();
  if (!perm.granted) throw new Error('Camera access is needed to take a photo of your CV.');
  // base64: true -> the camera hands us the image data directly (no file reading needed).
  const res = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.8, base64: true });
  if (res.canceled || !res.assets?.length) return null;
  const a = res.assets[0];
  return { uri: a.uri, name: 'cv-photo.jpg', mimeType: 'image/jpeg', size: a.fileSize, base64: a.base64 };
}
