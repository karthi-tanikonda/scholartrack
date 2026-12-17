import { useEffect, useRef } from 'react';
import { cn } from '@/lib/utils';

interface GlobeProps {
  className?: string;
  size?: number;
}

interface SpherePoint {
  x: number;
  y: number;
  z: number;
  isHub: boolean;
}

export default function Globe({ className, size = 460 }: GlobeProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    canvas.style.width = `${size}px`;
    canvas.style.height = `${size}px`;
    ctx.scale(dpr, dpr);

    // Fibonacci lattice points on unit sphere
    const totalPoints = 460;
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));
    const points: SpherePoint[] = [];

    for (let i = 0; i < totalPoints; i++) {
      const y = 1 - (i / (totalPoints - 1)) * 2;
      const rAtY = Math.sqrt(1 - y * y);
      const theta = goldenAngle * i;
      const x = Math.cos(theta) * rAtY;
      const z = Math.sin(theta) * rAtY;
      points.push({
        x,
        y,
        z,
        isHub: i % 37 === 0,
      });
    }

    const hubs = points.filter((p) => p.isHub);
    let angle = 0;
    let rafId = 0;

    const render = () => {
      ctx.clearRect(0, 0, size, size);

      const cx = size / 2;
      const cy = size / 2;
      const radius = size * 0.42;
      const tilt = 0.28;
      const cosTilt = Math.cos(tilt);
      const sinTilt = Math.sin(tilt);
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);

      // Soft outer halo in pale blue / warm beige
      const grad = ctx.createRadialGradient(cx, cy, radius * 0.2, cx, cy, radius * 1.15);
      grad.addColorStop(0, 'rgba(220, 232, 245, 0.35)');
      grad.addColorStop(0.75, 'rgba(220, 232, 245, 0.12)');
      grad.addColorStop(1, 'rgba(245, 242, 235, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, radius * 1.15, 0, Math.PI * 2);
      ctx.fill();

      // Subtle sphere outline
      ctx.strokeStyle = 'rgba(74, 123, 167, 0.18)';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.stroke();

      const project = (p: SpherePoint) => {
        const rx = p.x * cosA - p.z * sinA;
        const rz1 = p.x * sinA + p.z * cosA;
        const ry = p.y * cosTilt - rz1 * sinTilt;
        const rz = p.y * sinTilt + rz1 * cosTilt;
        return {
          sx: cx + rx * radius,
          sy: cy + ry * radius,
          z: rz,
          isHub: p.isHub,
        };
      };

      const projectedHubs = hubs.map(project).filter((h) => h.z > -0.1);

      // Subtle pale-blue connection arcs between visible research hubs
      ctx.lineWidth = 1;
      for (let i = 0; i < projectedHubs.length; i++) {
        for (let j = i + 1; j < projectedHubs.length; j++) {
          const a = projectedHubs[i];
          const b = projectedHubs[j];
          const dist = Math.hypot(a.sx - b.sx, a.sy - b.sy);
          if (dist < radius * 0.95) {
            const alpha = Math.max(0.05, Math.min(0.28, (a.z + b.z + 0.6) * 0.16));
            ctx.strokeStyle = `rgba(74, 123, 167, ${alpha.toFixed(2)})`;
            ctx.beginPath();
            ctx.moveTo(a.sx, a.sy);
            const midX = (a.sx + b.sx) / 2;
            const midY = (a.sy + b.sy) / 2 - dist * 0.12;
            ctx.quadraticCurveTo(midX, midY, b.sx, b.sy);
            ctx.stroke();
          }
        }
      }

      // Project & depth-sort all surface dots
      const projected = points.map(project).sort((a, b) => a.z - b.z);

      for (const pt of projected) {
        const depth = (pt.z + 1) / 2; // 0 (back) -> 1 (front)
        if (pt.isHub) {
          const r = 2.4 + depth * 2.2;
          ctx.fillStyle = `rgba(74, 123, 167, ${(0.25 + depth * 0.72).toFixed(2)})`;
          ctx.beginPath();
          ctx.arc(pt.sx, pt.sy, r, 0, Math.PI * 2);
          ctx.fill();
        } else {
          const r = 1.0 + depth * 1.1;
          ctx.fillStyle =
            pt.z > 0.15
              ? `rgba(74, 123, 167, ${(0.18 + depth * 0.45).toFixed(2)})`
              : `rgba(95, 102, 112, ${(0.08 + depth * 0.22).toFixed(2)})`;
          ctx.beginPath();
          ctx.arc(pt.sx, pt.sy, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      angle += 0.0028;
      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [size]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={cn('pointer-events-none select-none', className)}
    />
  );
}
