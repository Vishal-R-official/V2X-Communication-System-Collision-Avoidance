import React, { useState, useEffect, useRef } from 'react';
import './GalaxyLoadingScreen.css';

/**
 * GalaxyLoadingScreen — High-fidelity interactive loading screen.
 * Features a Canvas-based particle system and the real V2X Shield logo.
 */
export default function GalaxyLoadingScreen({ onEnter }) {
  const [leaving, setLeaving] = useState(false);
  const [taps, setTaps]       = useState(0);  // track taps for mobile double-tap
  const canvasRef  = useRef(null);
  const mouseRef   = useRef({ x: null, y: null });
  const requestRef = useRef();
  const tapTimer   = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx    = canvas.getContext('2d');
    let particles = [];

    const resize = () => {
      canvas.width  = window.innerWidth;
      canvas.height = window.innerHeight;
    };

    class Particle {
      constructor() { this.reset(); }

      reset() {
        this.x       = Math.random() * canvas.width;
        this.y       = Math.random() * canvas.height;
        this.size    = Math.random() * 2 + 0.5;
        this.speedX  = Math.random() * 0.5 - 0.25;
        this.speedY  = Math.random() * 0.5 - 0.25;
        this.opacity = Math.random() * 0.5 + 0.2;
      }

      update() {
        this.x += this.speedX;
        this.y += this.speedY;

        if (mouseRef.current.x !== null) {
          const dx       = mouseRef.current.x - this.x;
          const dy       = mouseRef.current.y - this.y;
          const distance = Math.sqrt(dx * dx + dy * dy);
          if (distance < 150) {
            const force = (150 - distance) / 150;
            this.x -= dx * force * 0.03;
            this.y -= dy * force * 0.03;
          }
        }

        if (this.x < 0 || this.x > canvas.width || this.y < 0 || this.y > canvas.height) {
          this.reset();
        }
      }

      draw() {
        ctx.fillStyle = `rgba(0, 212, 255, ${this.opacity})`;
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    const init = () => {
      particles = [];
      const count = Math.min(200, (window.innerWidth * window.innerHeight) / 4000);
      for (let i = 0; i < count; i++) particles.push(new Particle());
    };

    const animate = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      particles.forEach((p1, i) => {
        p1.update();
        p1.draw();
        for (let j = i + 1; j < particles.length; j++) {
          const p2 = particles[j];
          const dx = p1.x - p2.x;
          const dy = p1.y - p2.y;
          const distance = Math.sqrt(dx * dx + dy * dy);
          if (distance < 100) {
            ctx.strokeStyle = `rgba(0, 212, 255, ${0.15 * (1 - distance / 100)})`;
            ctx.lineWidth   = 0.5;
            ctx.beginPath();
            ctx.moveTo(p1.x, p1.y);
            ctx.lineTo(p2.x, p2.y);
            ctx.stroke();
          }
        }
      });
      requestRef.current = requestAnimationFrame(animate);
    };

    window.addEventListener('resize', resize);
    resize();
    init();
    animate();

    return () => {
      window.removeEventListener('resize', resize);
      cancelAnimationFrame(requestRef.current);
    };
  }, []);

  const handleMouseMove = (e) => {
    mouseRef.current = { x: e.clientX, y: e.clientY };
  };

  const handleTouchMove = (e) => {
    if (e.touches.length > 0) {
      mouseRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    }
  };

  const enter = () => {
    setLeaving(true);
    setTimeout(() => onEnter?.(), 800);
  };

  const handleDoubleClick = () => enter();

  // Mobile: detect double-tap within 400ms
  const handleTouchEnd = (e) => {
    mouseRef.current = { x: null, y: null };
    const now = Date.now();
    if (tapTimer.current && (now - tapTimer._lastTap) < 400) {
      clearTimeout(tapTimer.current);
      tapTimer.current    = null;
      tapTimer._lastTap   = null;
      enter();
    } else {
      tapTimer._lastTap   = now;
      tapTimer.current    = setTimeout(() => {
        tapTimer.current  = null;
        tapTimer._lastTap = null;
      }, 400);
    }
  };

  return (
    <div
      className={`galaxy-screen ${leaving ? 'leaving' : ''}`}
      onMouseMove={handleMouseMove}
      onTouchMove={handleTouchMove}
      onDoubleClick={handleDoubleClick}
      onTouchEnd={handleTouchEnd}
    >
      <canvas ref={canvasRef} className="particle-canvas" />
      <div className="nebula" />

      <div className="galaxy-content">

        {/* ── Logo area ───────────────────────────────────────────── */}
        <div className="galaxy-logo-container">
          <div className="galaxy-logo-ring" />
          <div className="galaxy-logo-ring galaxy-logo-ring--outer" />
          <div className="galaxy-logo-wrapper">
            <img
              src="/assets/logo.png.jpg"
              alt="V2X Shield Logo"
              className="v2x-logo-img-fixed"
              draggable={false}
            />
          </div>
        </div>

        {/* ── Brand text ──────────────────────────────────────────── */}
        <div className="brand-text">
          <h1 className="galaxy-title">V2X SHIELD</h1>
          <p className="galaxy-subtitle">SECURE COMMUNICATION &amp; CONNECTIVITY</p>
        </div>

        {/* ── Interaction hint ────────────────────────────────────── */}
        <div className="double-click-hint">
          {/* Show mouse icon on pointer devices, tap rings on touch */}
          <div className="hint-icon hint-icon--mouse">
            <div className="mouse-icon">
              <div className="mouse-wheel" />
            </div>
          </div>
          <div className="hint-icon hint-icon--touch">
            <div className="tap-ring tap-ring--1" />
            <div className="tap-ring tap-ring--2" />
            <span className="tap-finger">✦</span>
          </div>
          <div className="double-click-text">
            <span className="hint-desktop">DOUBLE CLICK TO ENGAGE</span>
            <span className="hint-mobile">DOUBLE TAP TO ENGAGE</span>
          </div>
        </div>

      </div>
    </div>
  );
}
