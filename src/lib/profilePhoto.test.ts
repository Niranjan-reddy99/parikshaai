import { beforeEach, describe, expect, it, vi } from 'vitest';

const bucket = {
  upload: vi.fn(),
  getPublicUrl: vi.fn(),
  list: vi.fn(),
  remove: vi.fn(),
};
const from = vi.fn((_name: string) => bucket);
vi.mock('../supabase', () => ({ supabase: { storage: { from: (name: string) => from(name) } } }));

import { MAX_PHOTO_BYTES, photoProblem, uploadProfilePhoto } from './profilePhoto';
import { ownPhoto, profilePhoto } from './avatars';

function file(type: string, size = 1000, name = 'me.jpg') {
  const f = new File([new Uint8Array(Math.min(size, 10))], name, { type });
  Object.defineProperty(f, 'size', { value: size });
  return f;
}

describe('photoProblem', () => {
  it('accepts JPG, PNG and WebP under 3 MB', () => {
    for (const t of ['image/jpeg', 'image/png', 'image/webp']) expect(photoProblem(file(t))).toBeNull();
  });
  it('refuses other types, SVG included, and big or empty files', () => {
    expect(photoProblem(file('image/svg+xml'))).toMatch(/JPG, PNG or WebP/);
    expect(photoProblem(file('application/pdf'))).toMatch(/JPG, PNG or WebP/);
    expect(photoProblem(file('image/jpeg', MAX_PHOTO_BYTES + 1))).toMatch(/under 3 MB/);
    expect(photoProblem(file('image/jpeg', 0))).toMatch(/empty/);
  });
});

describe('uploadProfilePhoto', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    bucket.upload.mockImplementation(async (path: string) => ({ data: { path }, error: null }));
    bucket.getPublicUrl.mockImplementation((path: string) => ({ data: { publicUrl: `https://cdn.example/${path}` } }));
    bucket.list.mockResolvedValue({ data: [], error: null });
    bucket.remove.mockResolvedValue({ data: [], error: null });
  });

  it('uploads into the student\'s own folder, named from the file type, never overwriting', async () => {
    const url = await uploadProfilePhoto('user-1', file('image/png', 1000, 'evil.svg'));
    expect(from).toHaveBeenCalledWith('profile-photos');
    const [path, , opts] = bucket.upload.mock.calls[0];
    expect(path).toMatch(/^user-1\/avatar-\d+\.png$/);
    expect(opts).toMatchObject({ contentType: 'image/png', upsert: false });
    expect(url).toBe(`https://cdn.example/${path}`);
  });

  it('removes the older photos and keeps the new one', async () => {
    bucket.list.mockImplementation(async () => ({
      data: [{ name: 'avatar-1.jpg' }, { name: bucket.upload.mock.calls[0][0].split('/')[1] }],
      error: null,
    }));
    await uploadProfilePhoto('user-1', file('image/jpeg'));
    expect(bucket.remove).toHaveBeenCalledWith(['user-1/avatar-1.jpg']);
  });

  it('still succeeds when the clean-up fails', async () => {
    bucket.list.mockRejectedValue(new Error('offline'));
    await expect(uploadProfilePhoto('user-1', file('image/jpeg'))).resolves.toMatch(/^https:/);
  });

  it('throws when the upload is refused, and refuses bad files before uploading', async () => {
    bucket.upload.mockResolvedValue({ data: null, error: new Error('Bucket not found') });
    await expect(uploadProfilePhoto('user-1', file('image/jpeg'))).rejects.toThrow('Bucket not found');
    bucket.upload.mockClear();
    await expect(uploadProfilePhoto('user-1', file('image/gif'))).rejects.toThrow(/JPG, PNG or WebP/);
    expect(bucket.upload).not.toHaveBeenCalled();
  });
});

describe('which photo is shown', () => {
  it('an uploaded photo wins over the Google one, which Google rewrites at every sign-in', () => {
    const meta = { pariksha_photo_url: 'https://cdn.example/mine.jpg', avatar_url: 'https://google/me.jpg' };
    expect(ownPhoto(meta)).toBe('https://cdn.example/mine.jpg');
    expect(profilePhoto(meta)).toBe('https://cdn.example/mine.jpg');
  });
  it('a chosen illustrated avatar wins over both', () => {
    expect(profilePhoto({ pariksha_avatar_id: 'turban', pariksha_photo_url: 'https://cdn.example/mine.jpg' })).toMatch(/\/avatars\//);
  });
  it('falls back to Google, then to nothing', () => {
    expect(ownPhoto({ picture: 'https://google/p.jpg' })).toBe('https://google/p.jpg');
    expect(ownPhoto({})).toBeNull();
  });
});
