'use client';
import { useEffect, useRef } from "react";

type Vec2 = { x: number; y: number };

type Lilypad = {
    position: Vec2;
    velocity: Vec2;
    radius: number; // collision radius
    image: HTMLImageElement;
    scaledWidth: number;
    scaledHeight: number;
};

interface LilyManagerProps {
    imageScale?: number;
    count?: number;
}

export default function LilyManager({ imageScale = 1.0, count = 10 }: LilyManagerProps) {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const mouseRef = useRef<Vec2>({ x: -1000, y: -1000 }); // Start off-screen
    const lilypadsRef = useRef<Lilypad[]>([]);
    const imageRef = useRef<HTMLImageElement | null>(null);

    useEffect(() => {
        const handleMove = (e: MouseEvent) => {
            mouseRef.current = { x: e.clientX, y: e.clientY };
        };
        const handleLeave = () => {
            mouseRef.current = { x: -1000, y: -1000 };
        };
        window.addEventListener("mousemove", handleMove);
        window.addEventListener("mouseleave", handleLeave);
        return () => {
            window.removeEventListener("mousemove", handleMove);
            window.removeEventListener("mouseleave", handleLeave);
        };
    }, []);

    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;

        const resize = () => {
            const dpr = window.devicePixelRatio || 1;
            canvas.width = window.innerWidth * dpr;
            canvas.height = window.innerHeight * dpr;
            canvas.style.width = `${window.innerWidth}px`;
            canvas.style.height = `${window.innerHeight}px`;
            ctx.scale(dpr, dpr);
        };
        resize();
        window.addEventListener("resize", resize);

        const loadImage = async () => {
            return new Promise<HTMLImageElement>((resolve, reject) => {
                const img = new Image();
                img.src = '/lily_pad.png';
                img.onload = () => {
                    imageRef.current = img;
                    resolve(img);
                };
                img.onerror = reject;
            });
        };

        const checkOverlap = (pos: Vec2, radius: number, existing: Lilypad[]): boolean => {
            for (const lily of existing) {
                const dist = Math.hypot(pos.x - lily.position.x, pos.y - lily.position.y);
                if (dist < radius + lily.radius) {
                    return true;
                }
            }
            return false;
        };

        const generateLilypads = (img: HTMLImageElement, width: number, height: number): Lilypad[] => {
            const lilypads: Lilypad[] = [];
            const scaledWidth = img.naturalWidth * imageScale;
            const scaledHeight = img.naturalHeight * imageScale;
            const radius = Math.max(scaledWidth, scaledHeight) / 2;
            const maxAttempts = 1000;

            for (let i = 0; i < count; i++) {
                let attempts = 0;
                let position: Vec2;
                
                do {
                    position = {
                        x: Math.random() * (width - scaledWidth) + scaledWidth / 2,
                        y: Math.random() * (height - scaledHeight) + scaledHeight / 2,
                    };
                    attempts++;
                } while (checkOverlap(position, radius, lilypads) && attempts < maxAttempts);

                if (attempts < maxAttempts) {
                    lilypads.push({
                        position,
                        velocity: { x: 0, y: 0 },
                        radius,
                        image: img,
                        scaledWidth,
                        scaledHeight,
                    });
                }
            }

            return lilypads;
        };

        const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

        let lastTime = performance.now();

        const step = (time: number) => {
            const dt = Math.min((time - lastTime) / 1000, 0.032);
            lastTime = time;

            if (!imageRef.current || lilypadsRef.current.length === 0) {
                requestAnimationFrame(step);
                return;
            }

            const width = window.innerWidth;
            const height = window.innerHeight;
            const mouse = mouseRef.current;
            const cursorRadius = 500; // Push radius
            const pushStrength = 2000; // Force strength
            const friction = 0.99; // Velocity damping

            ctx.clearRect(0, 0, canvas.width, canvas.height);

            // Update lilypads
            for (const lily of lilypadsRef.current) {
                // Cursor interaction - push away
                const distToMouse = Math.hypot(
                    lily.position.x - mouse.x,
                    lily.position.y - mouse.y
                );

                if (distToMouse < cursorRadius && distToMouse > 0) {
                    const angle = Math.atan2(
                        lily.position.y - mouse.y,
                        lily.position.x - mouse.x
                    );
                    const force = (cursorRadius - distToMouse) / cursorRadius;
                    lily.velocity.x += Math.cos(angle) * pushStrength * force * dt;
                    lily.velocity.y += Math.sin(angle) * pushStrength * force * dt;
                }

                // Apply velocity
                lily.position.x += lily.velocity.x * dt;
                lily.position.y += lily.velocity.y * dt;

                // Apply friction
                lily.velocity.x *= friction;
                lily.velocity.y *= friction;

                // Keep on screen - bounce off edges
                const halfWidth = lily.scaledWidth / 2;
                const halfHeight = lily.scaledHeight / 2;

                if (lily.position.x - halfWidth < 0) {
                    lily.position.x = halfWidth;
                    lily.velocity.x *= -0.5;
                } else if (lily.position.x + halfWidth > width) {
                    lily.position.x = width - halfWidth;
                    lily.velocity.x *= -0.5;
                }

                if (lily.position.y - halfHeight < 0) {
                    lily.position.y = halfHeight;
                    lily.velocity.y *= -0.5;
                } else if (lily.position.y + halfHeight > height) {
                    lily.position.y = height - halfHeight;
                    lily.velocity.y *= -0.5;
                }

                // Collision with other lilypads
                for (const other of lilypadsRef.current) {
                    if (lily === other) continue;

                    const dist = Math.hypot(
                        lily.position.x - other.position.x,
                        lily.position.y - other.position.y
                    );
                    const minDist = lily.radius + other.radius;

                    if (dist < minDist && dist > 0) {
                        const angle = Math.atan2(
                            lily.position.y - other.position.y,
                            lily.position.x - other.position.x
                        );
                        const overlap = minDist - dist;
                        const pushX = Math.cos(angle) * overlap * 0.5;
                        const pushY = Math.sin(angle) * overlap * 0.5;

                        lily.position.x += pushX;
                        lily.position.y += pushY;
                        other.position.x -= pushX;
                        other.position.y -= pushY;

                        // Transfer some velocity
                        const relativeVelX = lily.velocity.x - other.velocity.x;
                        const relativeVelY = lily.velocity.y - other.velocity.y;
                        const dot = relativeVelX * Math.cos(angle) + relativeVelY * Math.sin(angle);

                        if (dot < 0) {
                            const impulse = dot * 0.3;
                            lily.velocity.x -= Math.cos(angle) * impulse;
                            lily.velocity.y -= Math.sin(angle) * impulse;
                            other.velocity.x += Math.cos(angle) * impulse;
                            other.velocity.y += Math.sin(angle) * impulse;
                        }
                    }
                }

                // Draw lilypad
                ctx.save();
                ctx.translate(lily.position.x, lily.position.y);
                ctx.imageSmoothingEnabled = false;
                ctx.drawImage(
                    lily.image,
                    -lily.scaledWidth / 2,
                    -lily.scaledHeight / 2,
                    lily.scaledWidth,
                    lily.scaledHeight
                );
                ctx.restore();
            }

            requestAnimationFrame(step);
        };

        loadImage().then((img) => {
            const width = window.innerWidth;
            const height = window.innerHeight;
            lilypadsRef.current = generateLilypads(img, width, height);
            requestAnimationFrame(step);
        });

        return () => {
            window.removeEventListener("resize", resize);
        };
    }, [imageScale, count]);

    return <canvas ref={canvasRef} className="fixed top-0 left-0 w-full h-full pointer-events-none" />;
}