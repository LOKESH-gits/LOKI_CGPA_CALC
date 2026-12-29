import { Upload } from './vendor/tus.js';

const ACCOUNT_MAX_BYTES = 30 * 1024 * 1024;
const CREATOR_MAX_BYTES = 50 * 1024 * 1024;
const ALLOWED_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp'
]);

async function postJson(path, data) {
  const response = await fetch(path, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data)
  });

  const result = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(result.error || result.message || 'Photo request failed.');
  }

  return result;
}

export async function uploadProfilePhoto(file, onProgress = () => {}) {
  if (!(file instanceof File)) {
    throw new Error('Please select a valid image.');
  }

  if (!ALLOWED_TYPES.has(file.type)) {
    throw new Error('Choose a JPEG, PNG or WebP image.');
  }

  if (!file.size || file.size > ACCOUNT_MAX_BYTES) {
    throw new Error('Photo must be smaller than 30 MB.');
  }

  const ticketResult = await postJson('/api/storage/profile-upload', {
    contentType: file.type,
    size: file.size
  });

  const config = ticketResult.upload;

  if (!config?.endpoint || !config?.token || !config?.ticket) {
    throw new Error('Server returned an invalid upload ticket.');
  }

  return new Promise((resolve, reject) => {
    const upload = new Upload(file, {
      endpoint: config.endpoint,
      chunkSize: config.chunkSize || 6 * 1024 * 1024,
      retryDelays: [0, 1000, 3000, 5000, 10000],
      uploadDataDuringCreation: true,
      removeFingerprintOnSuccess: true,
      headers: {
        'x-signature': config.token
      },
      metadata: {
        bucketName: 'profile-photos',
        objectName: config.path,
        contentType: file.type,
        cacheControl: '3600',
        metadata: JSON.stringify({})
      },
      onProgress(bytesUploaded, bytesTotal) {
        onProgress({
          uploaded: bytesUploaded,
          total: bytesTotal,
          percent: Math.round(bytesUploaded / bytesTotal * 100)
        });
      },
      onError(error) {
        reject(error);
      },
      onSuccess: async () => {
        try {
          const result = await postJson(
            '/api/storage/profile-upload/complete',
            { ticket: config.ticket }
          );
          resolve(result);
        } catch (error) {
          reject(error);
        }
      }
    });

    upload.start();
  });
}


// Creator-page upload uses a separate authenticated endpoint.
export async function uploadCreatorPhoto(file, onProgress = () => {}) {
  if (!(file instanceof File)) throw new Error('Choose an image file.');
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type))
    throw new Error('Use a JPEG, PNG or WebP image.');
  if (file.size < 1 || file.size > CREATOR_MAX_BYTES)
    throw new Error('Image must be smaller than 50 MB.');

  const ticketResult = await postJson('/api/storage/creator-upload', {
    contentType: file.type,
    size: file.size
  });
  const config = ticketResult.upload;
  if (!config?.endpoint || !config?.token || !config?.ticket || !config?.path)
    throw new Error('Creator upload authorization was incomplete.');

  return new Promise((resolve, reject) => {
    const upload = new Upload(file, {
      endpoint: config.endpoint,
      chunkSize: config.chunkSize || 6 * 1024 * 1024,
      retryDelays: [0, 1000, 3000, 5000, 10000],
      uploadDataDuringCreation: true,
      removeFingerprintOnSuccess: true,
      headers: { 'x-signature': config.token },
      metadata: {
        bucketName: 'profile-photos',
        objectName: config.path,
        contentType: file.type,
        cacheControl: '3600',
        metadata: JSON.stringify({})
      },
      onProgress(bytesUploaded, bytesTotal) {
        onProgress({
          uploaded: bytesUploaded,
          total: bytesTotal,
          percent: Math.round(bytesUploaded / bytesTotal * 100)
        });
      },
      onError: reject,
      onSuccess: async () => {
        try {
          resolve(await postJson('/api/storage/creator-upload/complete', {
            ticket: config.ticket
          }));
        } catch (error) {
          reject(error);
        }
      }
    });
    upload.start();
  });
}
