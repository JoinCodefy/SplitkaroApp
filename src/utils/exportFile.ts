import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

export async function exportTextFile(
  filename: string,
  content: string,
  mimeType = 'application/json',
): Promise<void> {
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined' && typeof document !== 'undefined') {
      const blob = new Blob([content], { type: mimeType });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      URL.revokeObjectURL(url);
    }
    return;
  }

  const targetFile = new File(Paths.cache, filename);
  targetFile.create({ overwrite: true });
  await targetFile.write(content);

  const canShare = await Sharing.isAvailableAsync();
  if (canShare) {
    await Sharing.shareAsync(targetFile.uri, {
      mimeType,
      dialogTitle: filename,
    });
  }
}

export async function readTextFromPickedFile(asset: {
  uri: string;
  file?: globalThis.File;
}): Promise<string> {
  if (Platform.OS === 'web') {
    if (asset.file) {
      return await asset.file.text();
    }
    const resp = await fetch(asset.uri);
    return await resp.text();
  }

  const file = new File(asset.uri);
  return await file.text();
}
