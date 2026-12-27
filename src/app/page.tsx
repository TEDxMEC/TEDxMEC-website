// import ComingSoonScene from "@/components/ComingSoonScene";
import About from "@/components/home/About";
import Contact from "@/components/home/Contact";
import Footer from "@/components/home/Footer";
import Gallery from "@/components/home/Gallery";
import Landing from "@/components/home/Landing";
import Performances from "@/components/home/Performances";
import PreviousSpeakers from "@/components/home/PreviousSpeakers";
import Speakers from "@/components/home/Speakers";
import Team from "@/components/home/Team";
import { spaceForAvatar } from "@/components/styles";

export default function Home() {
  // return <ComingSoonScene />;
  return (
    <main className={`min-h-screen bg-page text-cream ${spaceForAvatar}`}>
      <Landing />
      <About />
      <Speakers />
      <Performances />
      <PreviousSpeakers />
      <Gallery />
      <Team />
      <Contact />
      <Footer />
    </main>
  );
}
