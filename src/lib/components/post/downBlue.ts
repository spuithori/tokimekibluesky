import { AppBskyEmbedVideo } from '$lib/atproto-guards';
import { getKlipyUrl, getTenorUrl } from '$lib/components/post/embedUtil';

function isGifEmbed(external: { uri?: string } | undefined): boolean {
    return !!external?.uri && !!(getTenorUrl(external.uri) || getKlipyUrl(external.uri));
}

export function hasDownloadableMedia(embed: any): boolean {
    const media = embed?.media ?? embed;

    return AppBskyEmbedVideo.isView(media) || isGifEmbed(media?.external);
}

export function getDownBlueUrl(post: { uri: string; author: { handle: string; did: string } }): string {
    const author = post.author.handle === 'handle.invalid' ? post.author.did : post.author.handle;
    const postUrl = `https://bsky.app/profile/${author}/post/${post.uri.split('/').pop()}`;

    return `https://down.blue/?url=${encodeURIComponent(postUrl)}`;
}
