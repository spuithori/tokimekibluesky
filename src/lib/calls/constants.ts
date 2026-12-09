import type { AllowIncoming } from '@bluelines-stream/sdk';

export const CALL_DEVICE = 'stream.bluelines.device';
export const ALLOW_CHOICES: readonly AllowIncoming[] = ['all', 'following-or-follower', 'mutuals'];
