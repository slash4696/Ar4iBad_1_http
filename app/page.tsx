import PortfolioExperience from "@/components/PortfolioExperience";
import { getSiteContent } from "@/lib/site-content";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const content = await getSiteContent();
  return <PortfolioExperience content={content} />;
}
