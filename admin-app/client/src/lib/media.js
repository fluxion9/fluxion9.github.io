// Photos, videos and files: previews and direct, signed uploads to Cloudinary.
import { post } from './api';

export const isUrl = value => /^https?:\/\//i.test(String(value || ''));
export const isCloudinary = value => /^https:\/\/res\.cloudinary\.com\//.test(String(value || ''));
export const isVideo = value => /\/video\/upload\//.test(String(value || '')) || /\.(mp4|webm|mov|m4v)(\?|$)/i.test(String(value || ''));
export const isDocument = value => /\/raw\/upload\//.test(String(value || '')) || /\.(pdf|docx?|pptx?|xlsx?|zip|csv|txt)(\?|$)/i.test(String(value || ''));
export const fileName = value => decodeURIComponent(String(value || '').split(/[?#]/)[0].split('/').pop() || '');

// A small preview of any media value: Cloudinary URLs are resized, repository paths
// (images/x.jpg) are loaded from the live website.
export function preview(value, siteUrl, size = 480) {
  if (!value) return '';
  if (isCloudinary(value)) {
    const transform = `c_fill,g_auto,w_${size},h_${Math.round(size * 0.66)},f_auto,q_auto`;
    const url = value.replace(/\/(image|video)\/upload\/(?![a-z]{1,3}_)/, `/$1/upload/${transform}/`);
    return isVideo(value) ? url.replace(/\.(mp4|webm|mov|m4v)(\?.*)?$/i, '.jpg') : url;
  }
  if (isUrl(value)) return value;
  return `${String(siteUrl || '').replace(/\/+$/, '')}/${String(value).replace(/^\/+/, '')}`;
}

// accept: images | media (photos and videos) | any (documents too)
export const acceptAttr = accept => (accept === 'any' ? '' : accept === 'media' ? 'image/*,video/*' : 'image/*');

export async function upload(file, { cloudName, apiKey, folder }, onProgress) {
  const timestamp = Math.floor(Date.now() / 1000);
  const params = { folder, timestamp };
  const { signature } = await post('/api/cloudinary/sign', { params });
  const form = new FormData();
  form.append('file', file);
  form.append('api_key', apiKey);
  form.append('timestamp', String(timestamp));
  form.append('folder', folder);
  form.append('signature', signature);
  const type = file.type.startsWith('image/') ? 'image' : file.type.startsWith('video/') ? 'video' : 'raw';
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `https://api.cloudinary.com/v1_1/${cloudName}/${type}/upload`);
    xhr.upload.onprogress = event => { if (event.lengthComputable) onProgress?.(event.loaded / event.total); };
    xhr.onload = () => {
      let data = {};
      try { data = JSON.parse(xhr.responseText || '{}'); } catch { /* ignore */ }
      if (xhr.status >= 200 && xhr.status < 300) resolve(data.secure_url);
      else reject(new Error(data.error?.message || `Upload failed (${xhr.status}).`));
    };
    xhr.onerror = () => reject(new Error('The upload was interrupted. Check your connection and try again.'));
    xhr.send(form);
  });
}
