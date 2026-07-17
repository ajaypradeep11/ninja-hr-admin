import { PlatformAdmin } from "@/components/platform-admin";

export default function Home() {
  // Both keys are required, not either: the proxy sends x-internal-key for the
  // backend's global guard AND x-platform-admin-key for the platform-admin
  // routes. With only one, every request 401s.
  const configured = Boolean(process.env.NINJA_HR_INTERNAL_KEY && process.env.NINJA_HR_PLATFORM_KEY);
  return <PlatformAdmin apiConfigured={configured} />;
}
