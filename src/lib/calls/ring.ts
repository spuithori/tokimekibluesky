const LOCK = 'tokimeki-call-ring';
const SOURCE = '/se/call-ring.mp3';
const LOOP_START = 0.3;
const LOOP_END = 16.3;
const ENTRY = 13.68;
const FADE = 0.015;
const VOLUME = 0.5;

export function ring(): () => void {
    let ctx: AudioContext | null = null;
    let release: (() => void) | undefined;
    let stopped = false;
    const abort = new AbortController();

    const start = async () => {
        try {
            const data = await (await fetch(SOURCE, { signal: abort.signal })).arrayBuffer();
            if (stopped) return;
            ctx = new AudioContext({ sampleRate: 44100 });
            const buffer = await ctx.decodeAudioData(data);
            if (stopped) return;
            const source = ctx.createBufferSource();
            const gain = ctx.createGain();
            source.buffer = buffer;
            source.loop = true;
            source.loopStart = LOOP_START;
            source.loopEnd = LOOP_END;
            source.connect(gain).connect(ctx.destination);
            await ctx.resume();
            if (stopped) return;
            const at = ctx.currentTime;
            gain.gain.setValueAtTime(0, at);
            gain.gain.linearRampToValueAtTime(VOLUME, at + FADE);
            source.start(at, ENTRY);
        } catch {
            return;
        }
    };

    if (navigator.locks) {
        navigator.locks.request(LOCK, { ifAvailable: true }, (lock) => {
            if (!lock || stopped) return;
            start();
            return new Promise<void>((resolve) => {
                release = resolve;
            });
        }).catch(() => {});
    } else {
        start();
    }

    return () => {
        stopped = true;
        abort.abort();
        ctx?.close().catch(() => {});
        ctx = null;
        release?.();
    };
}
