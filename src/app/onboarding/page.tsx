import type { Metadata } from "next";
import { Onboarding } from "../../ui/onboarding/Onboarding";

export const metadata: Metadata = { title: "Set up your demo wallet" };

export default function OnboardingPage() {
  return <Onboarding />;
}
