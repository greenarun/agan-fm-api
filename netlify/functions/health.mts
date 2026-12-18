import type { Config } from "@netlify/functions";

export default async () => Response.json({
  success: true,
  service: "Agan FM Radio API",
  status: "ok",
  timestamp: new Date().toISOString()
});

export const config: Config = {
  path: "/api/health"
};
