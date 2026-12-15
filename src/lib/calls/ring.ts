const LOCK = 'tokimeki-call-ring';
const SOURCE = '/se/call-ring.mp3';
const LOOP_START = 0.3;
const LOOP_END = 16.3;
const ENTRY = 13.68;
const FADE = 0.015;
const VOLUME = 0.5;

const TONE_RATE = 8000;
const TONE_HZ = 400;
const TONE_MOD_HZ = 16;
const TONE_ON = 1;
const TONE_CYCLE = 3;
const TONE_VOLUME = 0.25;

type Loop = {
    loopStart?: number;
    loopEnd?: number;
    entry?: number;
    volume: number;
};

async function play(ctx: AudioContext, buffer: AudioBuffer, { loopStart = 0, loopEnd = 0, entry = 0, volume }: Loop, stopped: () => boolean) {
    const source = ctx.createBufferSource();
    const gain = ctx.createGain();
    source.buffer = buffer;
    source.loop = true;
    source.loopStart = loopStart;
    source.loopEnd = loopEnd;
    source.connect(gain).connect(ctx.destination);
    await ctx.resume();
    if (stopped()) return;
    const at = ctx.currentTime;
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(volume, at + FADE);
    source.start(at, entry);
}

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
            await play(ctx, buffer, { loopStart: LOOP_START, loopEnd: LOOP_END, entry: ENTRY, volume: VOLUME }, () => stopped);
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

function tone(ctx: AudioContext): AudioBuffer {
    const buffer = ctx.createBuffer(1, TONE_RATE * TONE_CYCLE, TONE_RATE);
    const data = buffer.getChannelData(0);
    const on = TONE_RATE * TONE_ON;
    for (let i = 0; i < on; i++) {
        const t = i / TONE_RATE;
        data[i] = Math.sin(2 * Math.PI * TONE_HZ * t) * (0.5 - 0.5 * Math.cos(2 * Math.PI * TONE_MOD_HZ * t));
    }
    return buffer;
}

export function ringback(): () => void {
    let stopped = false;
    let ctx: AudioContext | null = null;

    try {
        ctx = new AudioContext();
        play(ctx, tone(ctx), { volume: TONE_VOLUME }, () => stopped).catch(() => {});
    } catch {
        ctx = null;
    }

    return () => {
        stopped = true;
        ctx?.close().catch(() => {});
        ctx = null;
    };
}
