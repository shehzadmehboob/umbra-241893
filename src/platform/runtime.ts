import { hostname } from "node:os";
export const instance = process.env.INSTANCE || hostname();
export const release = process.env.RELEASE || "dev";
