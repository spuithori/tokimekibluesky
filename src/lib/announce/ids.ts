export const ANNOUNCEMENT_IDS = ['calls'] as const;

export type AnnouncementId = (typeof ANNOUNCEMENT_IDS)[number];
