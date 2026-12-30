import { z } from "zod";

export const PlanTierSchema = z.enum(["free", "pro", "unlimited"]).default("unlimited");
export type PlanTier = z.infer<typeof PlanTierSchema>;

export interface PlanLimits {
  maxAssets: number;
  maxSnapshots: number;
  maxResponders: number;
  maxScheduledPosts: number;
  maxWebhooks: number;
  maxCards: number;
  maxTemplates: number;
}

export const PLAN_LIMITS: Record<PlanTier, PlanLimits> = {
  free: {
    maxAssets: 25,
    maxSnapshots: 3,
    maxResponders: 5,
    maxScheduledPosts: 3,
    maxWebhooks: 2,
    maxCards: 5,
    maxTemplates: 10,
  },
  pro: {
    maxAssets: 250,
    maxSnapshots: 25,
    maxResponders: 50,
    maxScheduledPosts: 30,
    maxWebhooks: 20,
    maxCards: 50,
    maxTemplates: 100,
  },
  unlimited: {
    maxAssets: Number.MAX_SAFE_INTEGER,
    maxSnapshots: Number.MAX_SAFE_INTEGER,
    maxResponders: Number.MAX_SAFE_INTEGER,
    maxScheduledPosts: Number.MAX_SAFE_INTEGER,
    maxWebhooks: Number.MAX_SAFE_INTEGER,
    maxCards: Number.MAX_SAFE_INTEGER,
    maxTemplates: Number.MAX_SAFE_INTEGER,
  },
};

export function getPlanLimits(tier: PlanTier | undefined): PlanLimits {
  return PLAN_LIMITS[tier ?? "unlimited"];
}
