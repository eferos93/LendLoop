import type { AuthConfig } from "convex/server";
import { env } from "./_generated/server";

/**
 * Convex validates Clerk-issued JWTs: `domain` must match the token issuer and
 * `applicationID` its audience. Activate the Convex integration in the Clerk
 * dashboard to get tokens with `aud: "convex"`.
 */
export default {
  providers: [
    {
      domain: env.CLERK_JWT_ISSUER_DOMAIN,
      applicationID: "convex",
    },
  ],
} satisfies AuthConfig;
