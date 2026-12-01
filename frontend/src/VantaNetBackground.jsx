import { useEffect } from 'react';

const NET_OPTIONS = {
  color: 0x76b49f,
  backgroundColor: 0xf8f7ef,
  points: 9,
  maxDistance: 21,
  spacing: 18,
  mouseControls: true,
  touchControls: true,
  gyroControls: false,
  scale: 1,
  scaleMobile: 0.72,
  showDots: true,
};

function supportsWebGL() {
  try {
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('webgl', { failIfMajorPerformanceCaveat: true })
      || canvas.getContext('experimental-webgl');
    if (!context) return false;
    context.getExtension('WEBGL_lose_context')?.loseContext();
    return true;
  } catch {
    return false;
  }
}

export default function VantaNetBackground({ hostRef }) {
  useEffect(() => {
    const host = hostRef.current;
    if (!host || !supportsWebGL()) return undefined;

    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (reducedMotion?.matches) return undefined;

    let effect = null;
    let disposed = false;
    let loading = false;
    let visible = false;

    const stop = () => {
      if (!effect) return;
      effect.destroy();
      effect = null;
      host.classList.remove('has-vanta-net');
    };

    const start = async () => {
      if (disposed || effect || loading) return;
      loading = true;
      try {
        const [{ default: THREE }, { default: NET }] = await Promise.all([
          import('three'),
          import('vanta/dist/vanta.net.min'),
        ]);
        if (disposed || !visible || !host.isConnected) return;
        effect = NET({
          ...NET_OPTIONS,
          el: host,
          THREE,
        });
        const canvas = host.querySelector('canvas');
        if (canvas) {
          canvas.setAttribute('aria-hidden', 'true');
          canvas.tabIndex = -1;
        }
        host.classList.add('has-vanta-net');
      } catch {
        stop();
      } finally {
        loading = false;
      }
    };

    let observer;
    if ('IntersectionObserver' in window) {
      observer = new IntersectionObserver(([entry]) => {
        visible = entry.isIntersecting;
        if (visible) start();
        else stop();
      }, { threshold: 0.05 });
      observer.observe(host);
    } else {
      visible = true;
      start();
    }

    return () => {
      disposed = true;
      observer?.disconnect();
      stop();
    };
  }, []);

  return null;
}
