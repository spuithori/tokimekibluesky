import { describe, it, expect } from 'vitest';
import { getDownBlueUrl, hasDownloadableMedia } from './downBlue';

const author = { handle: 'alice.bsky.social', did: 'did:plc:abc' };

describe('getDownBlueUrl', () => {
    it('hands the canonical bsky.app post URL to down.blue', () => {
        const url = getDownBlueUrl({ uri: 'at://did:plc:abc/app.bsky.feed.post/3kxyz', author });

        expect(url).toBe('https://down.blue/?url=' + encodeURIComponent('https://bsky.app/profile/alice.bsky.social/post/3kxyz'));
    });

    it('falls back to the DID when the handle is invalid', () => {
        const url = getDownBlueUrl({ uri: 'at://did:plc:abc/app.bsky.feed.post/3kxyz', author: { ...author, handle: 'handle.invalid' } });

        expect(decodeURIComponent(url.split('?url=')[1])).toBe('https://bsky.app/profile/did:plc:abc/post/3kxyz');
    });
});

describe('hasDownloadableMedia', () => {
    it('accepts a video embed', () => {
        expect(hasDownloadableMedia({ $type: 'app.bsky.embed.video#view', playlist: 'https://x/y.m3u8' })).toBe(true);
    });

    it('accepts a video inside a record-with-media embed', () => {
        expect(hasDownloadableMedia({ $type: 'app.bsky.embed.recordWithMedia#view', media: { $type: 'app.bsky.embed.video#view' } })).toBe(true);
    });

    it('accepts Tenor and Klipy GIF link cards', () => {
        const card = (uri: string) => ({ $type: 'app.bsky.embed.external#view', external: { uri } });

        expect(hasDownloadableMedia(card('https://media.tenor.com/abcAAAAC/cat.gif?ww=498&hh=280'))).toBe(true);
        expect(hasDownloadableMedia(card('https://static.klipy.com/ii/a/b/cat.gif?ww=498&hh=280'))).toBe(true);
    });

    it('rejects images, plain links and missing embeds', () => {
        expect(hasDownloadableMedia(undefined)).toBe(false);
        expect(hasDownloadableMedia({ $type: 'app.bsky.embed.images#view', images: [] })).toBe(false);
        expect(hasDownloadableMedia({ $type: 'app.bsky.embed.external#view', external: { uri: 'https://example.com' } })).toBe(false);
    });
});
