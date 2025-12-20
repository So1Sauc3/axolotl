'use client';

import { useEffect, useRef, useState } from 'react';

export default function FluidSimulation() {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const animationFrameRef = useRef<number | undefined>(undefined);
    const [waterFrames, setWaterFrames] = useState<Uint8Array[] | null>(null);

    // Load water alpha frames
    useEffect(() => {
        const loadWaterFrames = async () => {
            try {
                const response = await fetch('/water_alpha_frames.bin');
                const arrayBuffer = await response.arrayBuffer();
                const data = new Uint8Array(arrayBuffer);

                // Parse 32 frames, each 256 bytes (16x16)
                const FRAME_SIZE = 16;
                const FRAME_COUNT = 32;
                const frames: Uint8Array[] = [];

                for (let f = 0; f < FRAME_COUNT; f++) {
                    const frameData = data.slice(f * 256, (f + 1) * 256);
                    frames.push(frameData);
                }

                setWaterFrames(frames);
            } catch (error) {
                console.error('Failed to load water alpha frames:', error);
            }
        };

        loadWaterFrames();
    }, []);

    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        if (!waterFrames) return; // Wait for frames to load

        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        // Set canvas to full screen
        const resizeCanvas = () => {
            canvas.width = window.innerWidth;
            canvas.height = window.innerHeight;
        };
        resizeCanvas();
        window.addEventListener('resize', resizeCanvas);

        // Calculate grid dimensions to match canvas aspect ratio
        // Base resolution for the smaller dimension
        const BASE_RESOLUTION = 64;
        const aspectRatio = canvas.width / canvas.height;
        let GRID_WIDTH: number;
        let GRID_HEIGHT: number;

        if (aspectRatio >= 1) {
            // Landscape: width is larger
            GRID_WIDTH = Math.round(BASE_RESOLUTION * aspectRatio);
            GRID_HEIGHT = BASE_RESOLUTION;
        } else {
            // Portrait: height is larger
            GRID_WIDTH = BASE_RESOLUTION;
            GRID_HEIGHT = Math.round(BASE_RESOLUTION / aspectRatio);
        }

        // Create height and velocity fields
        const height = new Float32Array(GRID_WIDTH * GRID_HEIGHT);
        const velocity = new Float32Array(GRID_WIDTH * GRID_HEIGHT);
        const prevHeight = new Float32Array(GRID_WIDTH * GRID_HEIGHT);
        const prevVelocity = new Float32Array(GRID_WIDTH * GRID_HEIGHT);

        // Simulation parameters
        const DAMPING = 0.985;
        const DIFFUSION = 0.2;
        const FORCE_STRENGTH = 1.0;

        // Water texture animation
        const TEXTURE_SIZE = 16;
        const TEXTURE_FRAME_COUNT = 32;
        let textureFrameIndex = 0;
        let textureAnimationTime = 0;
        const TEXTURE_ANIMATION_SPEED = 0.02; // Adjust for animation speed

        // Cursor position
        let cursorX = 0;
        let cursorY = 0;
        let prevCursorX = 0;
        let prevCursorY = 0;

        // Convert screen coordinates to grid coordinates
        const screenToGrid = (screenX: number, screenY: number) => {
            const gridX = Math.floor((screenX / canvas.width) * GRID_WIDTH);
            const gridY = Math.floor((screenY / canvas.height) * GRID_HEIGHT);
            return { x: Math.max(0, Math.min(GRID_WIDTH - 1, gridX)), y: Math.max(0, Math.min(GRID_HEIGHT - 1, gridY)) };
        };

        // Get value at grid position with bounds checking
        const getValue = (arr: Float32Array, x: number, y: number): number => {
            if (x < 0 || x >= GRID_WIDTH || y < 0 || y >= GRID_HEIGHT) return 0;
            return arr[y * GRID_WIDTH + x];
        };

        // Set value at grid position with bounds checking
        const setValue = (arr: Float32Array, x: number, y: number, value: number): void => {
            if (x < 0 || x >= GRID_WIDTH || y < 0 || y >= GRID_HEIGHT) return;
            arr[y * GRID_WIDTH + x] = value;
        };

        // Add energy to the grid at cursor position
        const disturb = (x: number, y: number, strength: number): void => {
            const gridPos = screenToGrid(x, y);
            const idx = gridPos.y * GRID_WIDTH + gridPos.x;

            // Add energy based on cursor movement
            const dx = x - prevCursorX;
            const dy = y - prevCursorY;
            const movement = Math.sqrt(dx * dx + dy * dy);

            if (movement > 0) {
                height[idx] += strength * movement * 0.01;
                velocity[idx] += strength * movement * 0.01;
            }
        };

        // Update the fluid simulation
        const update = (): void => {
            // Copy current state to previous state
            prevHeight.set(height);
            prevVelocity.set(velocity);

            // Update each cell
            for (let y = 0; y < GRID_HEIGHT; y++) {
                for (let x = 0; x < GRID_WIDTH; x++) {
                    const idx = y * GRID_WIDTH + x;

                    // Calculate Laplacian for diffusion (using previous state)
                    const laplacianHeight =
                        getValue(prevHeight, x - 1, y) +
                        getValue(prevHeight, x + 1, y) +
                        getValue(prevHeight, x, y - 1) +
                        getValue(prevHeight, x, y + 1) -
                        4 * prevHeight[idx];

                    const laplacianVelocity =
                        getValue(prevVelocity, x - 1, y) +
                        getValue(prevVelocity, x + 1, y) +
                        getValue(prevVelocity, x, y - 1) +
                        getValue(prevVelocity, x, y + 1) -
                        4 * prevVelocity[idx];

                    // Update velocity with diffusion and damping
                    velocity[idx] = prevVelocity[idx] + DIFFUSION * laplacianVelocity;
                    velocity[idx] *= DAMPING;

                    // Update height based on velocity
                    height[idx] = prevHeight[idx] + velocity[idx] + DIFFUSION * laplacianHeight;
                    height[idx] *= DAMPING;
                }
            }
        };

        // Get texture alpha at grid position (tiled)
        const getTextureAlpha = (gridX: number, gridY: number, frameIndex: number): number => {
            // Tile the texture across the grid using modulo
            const texX = gridX % TEXTURE_SIZE;
            const texY = gridY % TEXTURE_SIZE;
            const texIdx = texY * TEXTURE_SIZE + texX;

            // Get the current frame
            const frame = waterFrames[frameIndex];
            if (!frame) return 0;

            // Convert byte (0-255) to normalized alpha (0-1)
            return frame[texIdx] / 255;
        };

        // Render the grid
        const render = (ctx: CanvasRenderingContext2D): void => {
            // Clear canvas to transparent (for overlay)
            ctx.clearRect(0, 0, canvas.width, canvas.height);

            // Update texture animation
            textureAnimationTime += TEXTURE_ANIMATION_SPEED;
            textureFrameIndex = Math.floor(textureAnimationTime) % TEXTURE_FRAME_COUNT;

            // Calculate cell size - grid matches canvas aspect ratio, so use full dimensions
            const cellWidth = canvas.width / GRID_WIDTH;
            const cellHeight = canvas.height / GRID_HEIGHT;

            // Draw each grid cell
            for (let y = 0; y < GRID_HEIGHT; y++) {
                for (let x = 0; x < GRID_WIDTH; x++) {
                    const idx = y * GRID_WIDTH + x;
                    const value = height[idx];

                    // Get texture alpha for this grid position
                    const textureAlpha = getTextureAlpha(x, y, textureFrameIndex)/2;

                    // Map height value to alpha (transparent to white)
                    const normalized = Math.max(-1, Math.min(1, value));
                    const intensity = normalized > 0.6 ? 0.8 :
                                    normalized > 0.275 ? 0.4 :
                                    normalized > 0.2 ? 0.7 :
                                    normalized > 0.1 ? 0.2 : 0.0;

                    // Combine texture alpha with fluid simulation alpha
                    // Apply texture alpha as base layer, then overlay fluid simulation on top
                    const fluidAlpha = Math.max(0, Math.min(1, intensity));
                    // Base texture alpha, then add fluid simulation on top with additive blending
                    const combinedAlpha = Math.min(1, textureAlpha + fluidAlpha * (1 - textureAlpha));

                    ctx.fillStyle = `rgba(255, 255, 255, ${combinedAlpha})`;
                    ctx.fillRect(x * cellWidth, y * cellHeight, cellWidth, cellHeight);
                }
            }
        };

        // Animation loop
        const loop = (): void => {
            update();
            render(ctx);
            animationFrameRef.current = requestAnimationFrame(loop);
        };

        // Track cursor movement
        const handleMouseMove = (e: MouseEvent): void => {
            prevCursorX = cursorX;
            prevCursorY = cursorY;
            cursorX = e.clientX;
            cursorY = e.clientY;
            disturb(cursorX, cursorY, FORCE_STRENGTH);
        };

        const handleTouchMove = (e: TouchEvent): void => {
            if (e.touches.length > 0) {
                e.preventDefault();
                prevCursorX = cursorX;
                prevCursorY = cursorY;
                cursorX = e.touches[0].clientX;
                cursorY = e.touches[0].clientY;
                disturb(cursorX, cursorY, FORCE_STRENGTH);
            }
        };

        // Add event listeners
        window.addEventListener('mousemove', handleMouseMove);
        window.addEventListener('touchmove', handleTouchMove, { passive: false });

        // Start animation loop
        loop();

        // Cleanup
        return () => {
            window.removeEventListener('resize', resizeCanvas);
            window.removeEventListener('mousemove', handleMouseMove);
            window.removeEventListener('touchmove', handleTouchMove);
            if (animationFrameRef.current) {
                cancelAnimationFrame(animationFrameRef.current);
            }
        };
    }, [waterFrames]);

    return (
        <canvas
            ref={canvasRef}
            className="fixed top-0 left-0 w-full h-full"
            style={{ imageRendering: 'pixelated' }}
        />
    );
}

