"use client";

import { useRef } from "react";
import FluidSimulation from './components/FluidSimulation';
import LilyManager from './components/LilyManager';
import ProceduralAnim from './components/ProceduralAnim';

export default function Home() {
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const startAudio = () => {
    if (!audioRef.current) {
      audioRef.current = new Audio("/audio/left_to_bloom");
      audioRef.current.loop = true;
      audioRef.current.volume = 0.5;
    }
    audioRef.current.play();
  };

  return (
    <main className="min-h-screen bg-[#0051ff]" onClick={startAudio}>
      <ProceduralAnim />
      <FluidSimulation />
      <LilyManager imageScale={16} />
    </main>
  );
}
