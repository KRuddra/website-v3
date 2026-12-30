import Hero from "@/components/Hero";
import PhotoCarousel from "@/components/PhotoCarousel";
import ExperienceList from "@/components/ExperienceList";
import FeaturedProjects from "@/components/FeaturedProjects";
import TypingStats from "@/components/TypingStats";

export default function HomePage() {
  return (
    <div className="space-y-20">
      <Hero />
      <ExperienceList />
      <PhotoCarousel />
      <TypingStats />
      <FeaturedProjects />
    </div>
  );
}
