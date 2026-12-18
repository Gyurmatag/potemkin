"use client";

import { emailOTPClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";

/** The browser side of Better Auth: same origin, email one-time codes. */
export const authClient = createAuthClient({ plugins: [emailOTPClient()] });
