/**
 * Export a CV as PDF or Word and send it anywhere (owner 2026-12-05).
 * Used by My CV (the master CV) and each job's tailored CV.
 *
 *   const f = await cvFile({ format, profile, name, skills, target, exportDocx })
 *       format 'pdf'  - made on the phone (expo-print, layout: cv/cvHtml.js)
 *              'docx' - made by the server (export-routes.js), same layout
 *       target { title, employer } on a tailored CV, null for the master CV
 *       -> a File with a clear name, e.g.
 *          "Thandi Mokoena - CV - Data Engineer - Acme Bank.pdf"
 *   await shareFile(f, title)   the phone's share sheet: WhatsApp, email,
 *                               Bluetooth, Drive... (Android and iOS)
 *   await saveFile(f)           keep a copy: Android - pick a folder (opens
 *                               at Downloads); iOS - "Save to Files" in the
 *                               share sheet. -> { saved, where }
 *
 * Permission fix: the PDF is written fresh into the app's own cache from the
 * print's base64 (not moved from the print's folder, which Expo Go may not
 * let the app touch - "Missing permission"). If writing still fails, the
 * print's own file is shared as it is.
 *
 * WhatsApp: an app can only hand a FILE to WhatsApp through the phone's share
 * sheet (a WhatsApp link carries text only).
 */
import { Platform } from 'react-native';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Directory, File, Paths } from 'expo-file-system';
import { cvHtml } from '../components/cv/cvHtml';

export const FORMATS = {
  pdf: { label: 'PDF', ext: 'pdf', mime: 'application/pdf', uti: 'com.adobe.pdf' },
  docx: {
    label: 'Word',
    ext: 'docx',
    mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    uti: 'org.openxmlformats.wordprocessingml.document',
  },
};

const clean = (s) =>
  String(s || '')
    .replace(/[\\/:*?"<>|@#%{}^~[\]`]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 50);

/** Firstname_Lastname_JobTitle_CV (owner 2026-12-06), e.g. Lerato_Dlamini_Junior_Data_Analyst_CV.pdf */
export function fileBase(name, target) {
  const part = (s) =>
    clean(s)
      .replace(/[^\p{L}\p{N} -]+/gu, '')
      .trim()
      .replace(/[\s-]+/g, '_');
  const names = clean(name).split(' ').filter(Boolean);
  const person = names.length > 1 ? [names[0], names[names.length - 1]] : names;
  return [...person.map(part), part(target?.title), 'CV'].filter(Boolean).join('_') || 'My_CV';
}

/** Write base64 into a new, nicely named file in the app's cache. */
async function writeCache(fileName, base64) {
  const out = new File(Paths.cache, fileName);
  if (out.exists) out.delete();
  out.create();
  await out.write(base64, { encoding: 'base64' });
  return { uri: out.uri, name: fileName, base64 };
}

export async function cvFile({ format = 'pdf', profile, name, skills, target = null, exportDocx }) {
  const f = FORMATS[format];
  const fileName = `${fileBase(name, target)}.${f.ext}`;
  const doc = { profile: { ...profile, fullName: name }, skills, target };
  if (format === 'docx') {
    const { data } = await exportDocx(doc);
    return { ...(await writeCache(fileName, data)), format };
  }
  const printed = await Print.printToFileAsync({ html: cvHtml(doc), base64: true });
  try {
    return { ...(await writeCache(fileName, printed.base64)), format };
  } catch (e) {
    console.warn('[share-cv] could not name the file, sharing the print as it is:', e?.message);
    return { uri: printed.uri, name: fileName, base64: printed.base64, format };
  }
}

export async function shareFile(file, title = 'Send my CV') {
  if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is not available on this phone.');
  const f = FORMATS[file.format];
  await Sharing.shareAsync(file.uri, { mimeType: f.mime, UTI: f.uti, dialogTitle: title });
}

const DOWNLOADS = 'content://com.android.externalstorage.documents/tree/primary%3ADownload';

export async function saveFile(file) {
  if (Platform.OS !== 'android') {
    await shareFile(file, 'Save my CV'); // iOS: "Save to Files" is in the sheet
    return { saved: false, sheet: true };
  }
  let dir;
  try {
    dir = await Directory.pickDirectoryAsync(DOWNLOADS);
  } catch {
    return { saved: false }; // folder picker closed
  }
  if (!dir) return { saved: false };
  const copy = dir.createFile(file.name.replace(/\.(pdf|docx)$/i, ''), FORMATS[file.format].mime);
  await copy.write(file.base64, { encoding: 'base64' });
  return { saved: true, where: decodeURIComponent(dir.uri).split(/[:/]/).filter(Boolean).pop() || 'your phone' };
}
