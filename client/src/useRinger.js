import { useEffect } from 'react';

/** Beep and flash the tab title while a call is ringing for this agent. */
export function useRinger(active) {
  useEffect(() => {
    if (!active) return undefined;
    const original = document.title;
    let ctx;
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
    } catch {
      ctx = null;
    }
    const beep = () => {
      if (!ctx) return;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = 880;
      gain.gain.setValueAtTime(0.15, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.6);
      osc.connect(gain).connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.6);
    };
    let flip = false;
    beep();
    const t = setInterval(() => {
      beep();
      flip = !flip;
      document.title = flip ? '📞 INCOMING CALL' : original;
    }, 1200);
    return () => {
      clearInterval(t);
      document.title = original;
      if (ctx) ctx.close();
    };
  }, [active]);
}
