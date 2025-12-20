import FluidSimulation from './components/FluidSimulation';
import LilyManager from './components/LilyManager';
import ProceduralAnim from './components/ProceduralAnim';

export default function Home() {
  return (
    <main className="min-h-screen bg-[#0051ff]">
      <ProceduralAnim />
      <FluidSimulation />
      <LilyManager imageScale={16} />
    </main>
  );
}
