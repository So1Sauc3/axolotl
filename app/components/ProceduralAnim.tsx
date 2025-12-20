'use client';
import { useEffect, useRef } from "react";

type Vec2 = { x: number; y: number };

type Segment = {
    image: HTMLImageElement;
    length: number;
    parentAnchor: Vec2;
    childAnchor: Vec2;
    position: Vec2; // world position of the image center
    rotation: number; // radians
};

type AnchorPreset = {
    parent: [number, number]; // normalized (0-1) inside the png
    child: [number, number]; // normalized (0-1) inside the png
};

type LegAttachment = {
    legSegmentIndex: number; // index of the leg segment in segments array
    bodyAnchor: [number, number]; // normalized (0-1) attachment point on body
    legAnchor: [number, number]; // normalized (0-1) attachment point on leg
    rotationOffset: number; // rotation offset in radians relative to body rotation
};

const IMAGE_SCALE = 16.0; // Controls the size scaling of the chain of images

const anchorPresets: AnchorPreset[] = [
    { parent: [0.0, 0.0], child: [0.4, 0.5] }, // head
    { parent: [0.0, 0.5], child: [1.0, 0.5] }, // body
    { parent: [1.0, 0.5], child: [0.0, 0.5] }, // tail
    { parent: [0.0, 0.5], child: [1.0, 0.0] }, // tail 2
];

const legAttachments: LegAttachment[] = [
    {
        legSegmentIndex: 4,
        bodyAnchor: [0.0, 1.0],
        legAnchor: [0.5, 1.0],
        rotationOffset: 3/4*Math.PI,
    },
    {
        legSegmentIndex: 5,
        bodyAnchor: [0.0, 0.0],
        legAnchor: [0.5, 0.0],
        rotationOffset: 5/4*Math.PI,
    },
    {
        legSegmentIndex: 6,
        bodyAnchor: [1.0, 1.0],
        legAnchor: [0.5, 1.0],
        rotationOffset: 3/4*Math.PI,
    },
    {
        legSegmentIndex: 7,
        bodyAnchor: [1.0, 0.0],
        legAnchor: [0.5, 0.0],
        rotationOffset: 5/4*Math.PI,
    },
];

function rotate(vec: Vec2, angle: number): Vec2 {
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    return { x: vec.x * cos - vec.y * sin, y: vec.x * sin + vec.y * cos };
}

function normalizeAngle(a: number) { return Math.atan2(Math.sin(a), Math.cos(a)) }
function lerp(a: number, b: number, t: number) { return a + (b - a) * t; }
function lerpAngle(a: number, b: number, t: number) { return a + normalizeAngle(b - a) * t }

export default function ProceduralAnim() {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const mouseRef = useRef<Vec2>({ x: 0, y: 0 });

    useEffect(() => {
        const handleMove = (e: MouseEvent) => {
            mouseRef.current = { x: e.clientX, y: e.clientY };
        };
        window.addEventListener("mousemove", handleMove);
        return () => window.removeEventListener("mousemove", handleMove);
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

        const loadImages = async () => {
            const parts = [1, 2, 3, 4, 5, 6, 7, 8];
            const images = await Promise.all(
                parts.map(
                    (id) =>
                        new Promise<HTMLImageElement>((resolve, reject) => {
                            const img = new Image();
                            img.src = `/parts/${id}.png`;
                            img.onload = () => resolve(img);
                            img.onerror = reject;
                        })
                )
            );

            const segments: Segment[] = images.map((image, idx) => {
                const preset = anchorPresets[idx] ?? anchorPresets[anchorPresets.length - 1];
                const scaledWidth = image.naturalWidth * IMAGE_SCALE;
                const scaledHeight = image.naturalHeight * IMAGE_SCALE;
                const parentAnchor: Vec2 = {
                    x: scaledWidth * (preset.parent?.[0] ?? 0.5) - scaledWidth / 2,
                    y: scaledHeight * (preset.parent?.[1] ?? 0.5) - scaledHeight / 2,
                };
                const childAnchor: Vec2 = {
                    x: scaledWidth * (preset.child?.[0] ?? 0.5) - scaledWidth / 2,
                    y: scaledHeight * (preset.child?.[1] ?? 0.5) - scaledHeight / 2,
                };
                const length = Math.hypot(childAnchor.x - parentAnchor.x, childAnchor.y - parentAnchor.y);
                return {
                    image,
                    length,
                    parentAnchor,
                    childAnchor,
                    position: { x: window.innerWidth / 2, y: window.innerHeight / 2 + idx * 15 * IMAGE_SCALE },
                    rotation: 0,
                };
            });

            let lastTime = performance.now();

            const step = (time: number) => {
                const dt = Math.min((time - lastTime) / 1000, 0.032);
                lastTime = time;
                ctx.clearRect(0, 0, canvas.width, canvas.height);

                const target = mouseRef.current.x || mouseRef.current.y ? mouseRef.current : { x: window.innerWidth / 2, y: window.innerHeight / 2 };

                // Update head: ease toward cursor
                const head = segments[0];
                head.position.x = lerp(head.position.x, target.x+10, 10*dt);
                head.position.y = lerp(head.position.y, target.y+10, 10*dt);
                head.rotation = Math.atan2(target.y - head.position.y, target.x - head.position.x);

                const body = segments[1];
                const pcWorldHead = {
                    x: head.position.x + rotate(head.childAnchor, head.rotation).x,
                    y: head.position.y + rotate(head.childAnchor, head.rotation).y,
                };
                body.rotation = lerpAngle(body.rotation, head.rotation+Math.PI, 10*dt);
                const bodyAnchorWorld = rotate(body.parentAnchor, body.rotation);
                body.position = {
                    x: pcWorldHead.x - bodyAnchorWorld.x,
                    y: pcWorldHead.y - bodyAnchorWorld.y,
                };

                // Attach legs to body
                const bodyScaledWidth = body.image.naturalWidth * IMAGE_SCALE;
                const bodyScaledHeight = body.image.naturalHeight * IMAGE_SCALE;
                
                for (const attachment of legAttachments) {
                    const leg = segments[attachment.legSegmentIndex];
                    const legScaledWidth = leg.image.naturalWidth * IMAGE_SCALE;
                    const legScaledHeight = leg.image.naturalHeight * IMAGE_SCALE;
                    
                    // Calculate body attachment point in pixel coordinates (normalized to offset from center)
                    const bodyAnchor: Vec2 = {
                        x: bodyScaledWidth * attachment.bodyAnchor[0] - bodyScaledWidth / 2,
                        y: bodyScaledHeight * attachment.bodyAnchor[1] - bodyScaledHeight / 2,
                    };
                    
                    // Calculate leg attachment point in pixel coordinates (normalized to offset from center)
                    const legAnchor: Vec2 = {
                        x: legScaledWidth * attachment.legAnchor[0] - legScaledWidth / 2,
                        y: legScaledHeight * attachment.legAnchor[1] - legScaledHeight / 2,
                    };
                    
                    // Calculate body attachment point in world space
                    const bodyAnchorWorld = {
                        x: body.position.x + rotate(bodyAnchor, body.rotation).x,
                        y: body.position.y + rotate(bodyAnchor, body.rotation).y,
                    };
                    
                    // Apply rotation to leg
                    leg.rotation = lerpAngle(leg.rotation, body.rotation + attachment.rotationOffset, 10 * dt);
                    
                    // Calculate leg attachment point in world space
                    const legAnchorWorld = rotate(legAnchor, leg.rotation);
                    
                    // Position leg so its attachment point aligns with body's attachment point
                    leg.position = {
                        x: bodyAnchorWorld.x - legAnchorWorld.x,
                        y: bodyAnchorWorld.y - legAnchorWorld.y,
                    };
                }
                

                // Solve forward along the chain, exclude 5 (leg)
                for (let i = 2; i < segments.length-4; i++) {
                    const parent = segments[i - 1];
                    const current = segments[i];

                    // Calculate parent's child anchor in world space
                    const parentChildWorld = {
                        x: parent.position.x + rotate(parent.childAnchor, parent.rotation).x,
                        y: parent.position.y + rotate(parent.childAnchor, parent.rotation).y,
                    };
                    // Rotate the segment so its local direction aligns with the parent's rotation direction
                    // This makes the segment continue naturally from the parent without aiming at the cursor
                    current.rotation = lerpAngle(current.rotation, parent.rotation+Math.PI, 10*dt);

                    // Position so that the parentAnchor sits exactly on parent's child anchor
                    const parentAnchorWorld = rotate(current.parentAnchor, current.rotation);
                    current.position = {
                        x: parentChildWorld.x - parentAnchorWorld.x,
                        y: parentChildWorld.y - parentAnchorWorld.y,
                    };
                }

                // Draw (in reverse order so children are drawn first, parents on top)
                for (let i = segments.length - 1; i >= 0; i--) {
                    const seg = segments[i];
                    ctx.save();
                    ctx.translate(seg.position.x, seg.position.y);
                    ctx.rotate(seg.rotation);
                    const scaledWidth = seg.image.naturalWidth * IMAGE_SCALE;
                    const scaledHeight = seg.image.naturalHeight * IMAGE_SCALE;
                    ctx.imageSmoothingEnabled = false;
                    ctx.drawImage(seg.image, -scaledWidth / 2, -scaledHeight / 2, scaledWidth, scaledHeight);
                    ctx.restore();
                }

                requestAnimationFrame(step);
            };

            requestAnimationFrame(step);
        };

        loadImages();

        return () => {
            window.removeEventListener("resize", resize);
        };
    }, []);

    return <canvas ref={canvasRef} className="fixed top-0 left-0 w-full h-full" />;
}