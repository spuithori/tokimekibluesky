export const EMOJI_FONT = "'Apple Color Emoji', 'Segoe UI Emoji', 'Noto Color Emoji', 'Twemoji Mozilla', sans-serif";

const SIZE = 16;

export function createSupportCheck(): (char: string) => boolean {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = SIZE;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) {
        return () => true;
    }
    context.font = `${SIZE - 4}px ${EMOJI_FONT}`;
    context.textBaseline = 'top';
    const limit = context.measureText('😀').width * 1.5;

    const draw = (char: string, color: string) => {
        context.clearRect(0, 0, SIZE, SIZE);
        context.fillStyle = color;
        context.fillText(char, 0, 0);
        return context.getImageData(0, 0, SIZE, SIZE).data;
    };

    return (char) => {
        if (context.measureText(char).width > limit) {
            return false;
        }
        const dark = draw(char, '#000');
        const light = draw(char, '#f00');
        let painted = false;
        for (let i = 0; i < dark.length; i += 4) {
            if (dark[i] !== light[i]) return false;
            painted ||= dark[i + 3] > 0;
        }
        return painted;
    };
}
