import { createRateLimiter } from "@allshift/platform/rate-limit";
export const limiter = createRateLimiter({ namespace: "testshift" });
