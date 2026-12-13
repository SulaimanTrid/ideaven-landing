import { AnnouncementStrip } from "@/components/landing/announcement-strip";
import { LandingNavbar } from "@/components/landing/landing-navbar";
import { LandingSmoothScroll } from "@/components/landing/landing-smooth-scroll";
import { LandingMotionConfig } from "@/components/landing/landing-motion-config";
import { Hero } from "@/components/landing/hero";
import { WorkspacePreviewSection } from "@/components/landing/workspace-preview-section";
import { PlatformFeatures } from "@/components/landing/platform-features";
import { BuildPipeline } from "@/components/landing/build-pipeline";
import { GameShowcase } from "@/components/landing/game-showcase";
import { ShowcaseSection } from "@/components/landing/showcase-section";
import { HowItWorks } from "@/components/landing/how-it-works";
import { TokenEconomy } from "@/components/landing/token-economy";
import { Waitlist } from "@/components/landing/waitlist";
import { LandingFooter } from "@/components/landing/footer";

export default function HomePage() {
  return (
    <LandingMotionConfig>
      <div className="font-geist">
        <LandingSmoothScroll />
        <AnnouncementStrip />
        <LandingNavbar />
        <Hero />
        <WorkspacePreviewSection />
        <PlatformFeatures />
        <BuildPipeline />
        <GameShowcase />
        <ShowcaseSection />
        <HowItWorks />
        <TokenEconomy />
        <Waitlist />
        <LandingFooter />
      </div>
    </LandingMotionConfig>
  );
}
