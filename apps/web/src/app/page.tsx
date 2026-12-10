import { AnnouncementStrip } from "@/components/landing/announcement-strip";
import { LandingNavbar } from "@/components/landing/landing-navbar";
import { Hero } from "@/components/landing/hero";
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
    <div className="font-geist">
      <AnnouncementStrip />
      <LandingNavbar />
      <Hero />
      <PlatformFeatures />
      <BuildPipeline />
      <GameShowcase />
      <ShowcaseSection />
      <HowItWorks />
      <TokenEconomy />
      <Waitlist />
      <LandingFooter />
    </div>
  );
}
