/** Image picking + preview-URL resolution helpers. */
import * as ImagePicker from 'expo-image-picker'
import { Alert } from 'react-native'
import { pagesSiteUrl, type GitHubRepoSettings } from '@kh-tech/shared'

export interface PickedImage {
  uri: string
  fileName: string
}

/**
 * Open the photo library. Returns [] if permission is denied or the user
 * cancels (an explanatory alert is shown on denial).
 */
export async function pickImages(
  allowsMultipleSelection: boolean,
): Promise<PickedImage[]> {
  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync()
  if (!permission.granted) {
    Alert.alert(
      'Photo access needed',
      'Allow photo library access in Settings to pick images for upload.',
    )
    return []
  }
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsMultipleSelection,
    quality: 0.85,
  })
  if (result.canceled) return []
  return result.assets.map((asset) => ({
    uri: asset.uri,
    fileName: asset.fileName ?? asset.uri.split('/').pop() ?? 'image.jpg',
  }))
}

/**
 * Resolve a stored image reference to a previewable URI:
 * absolute URLs and local file URIs pass through; public paths like
 * "/images/projects/foo.svg" resolve against the configured repo's
 * GitHub Pages URL (empty until the repo is set in the Publish tab).
 */
export function resolveImageUri(
  src: string,
  settings?: Pick<GitHubRepoSettings, 'owner' | 'repo'>,
): string {
  const value = src.trim()
  if (!value) return ''
  if (
    value.startsWith('https://') ||
    value.startsWith('http://') ||
    value.startsWith('file://') ||
    value.startsWith('content://') ||
    value.startsWith('data:')
  ) {
    return value
  }
  const siteUrl = settings ? pagesSiteUrl(settings) : ''
  return siteUrl ? `${siteUrl}${value.replace(/^\/+/, '')}` : value
}
