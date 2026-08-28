const SUPPORTED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

export function resolveProfilePhotoURL(profile, fallbackURL = null) {
  if (typeof profile?.profilePhotoBase64 === 'string' && profile.profilePhotoBase64) {
    const contentType = SUPPORTED_IMAGE_TYPES.has(profile?.profilePhotoContentType)
      ? profile.profilePhotoContentType
      : 'image/jpeg';
    return `data:${contentType};base64,${profile.profilePhotoBase64}`;
  }

  if (typeof profile?.profilePhotoDataUrl === 'string' && profile.profilePhotoDataUrl.startsWith('data:image/')) {
    return profile.profilePhotoDataUrl;
  }

  return typeof profile?.photoURL === 'string' && profile.photoURL
    ? profile.photoURL
    : fallbackURL;
}
