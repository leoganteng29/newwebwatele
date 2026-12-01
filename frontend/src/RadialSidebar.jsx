import { useEffect, useRef, useState } from 'react';
import { RADIAL_PAGES, getRadialOffsets } from './radialLayout.js';
import {
  Activity,
  ArrowRight,
  Bot,
  ChevronDown,
  CircleHelp,
  Command,
  Grid2X2,
  KeyRound,
  LayoutDashboard,
  Menu,
  Settings,
  Terminal,
  X,
} from 'lucide-react';

const items = [
  { label: 'Overview', page: RADIAL_PAGES[0], Icon: LayoutDashboard },
  { label: 'My Bots', page: RADIAL_PAGES[1], Icon: Bot },
  { label: 'Menu Editor', page: RADIAL_PAGES[2], Icon: Grid2X2 },
  { label: 'Command Manager', page: RADIAL_PAGES[3], Icon: Command },
  { label: 'License', page: RADIAL_PAGES[4], Icon: KeyRound },
  { label: 'Templates', page: RADIAL_PAGES[5], Icon: Terminal },
  { label: 'Activity Logs', page: RADIAL_PAGES[6], Icon: Activity },
  { label: 'Settings', page: RADIAL_PAGES[7], Icon: Settings },
];

export default function RadialSidebar({ page, onNavigate, botsCount, username, mobile, onCloseMobile, onProfile }) {
  const [open, setOpen] = useState(false);
  const stageRef = useRef(null);
  const toggleRef = useRef(null);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return undefined;

    function updateOrbitPositions() {
      const orbit = stage.querySelector('.radial-orbit');
      const radius = orbit?.getBoundingClientRect().width / 2 || 74;
      const offsets = getRadialOffsets(radius);
      stage.querySelectorAll('.radial-item').forEach((button, index) => {
        button.style.setProperty('--radial-x', `${offsets[index].x.toFixed(2)}px`);
        button.style.setProperty('--radial-y', `${offsets[index].y.toFixed(2)}px`);
      });
    }

    updateOrbitPositions();
    window.addEventListener('resize', updateOrbitPositions);
    return () => window.removeEventListener('resize', updateOrbitPositions);
  }, []);

  useEffect(() => {
    if (!open && !mobile) return undefined;

    function handleKeyDown(event) {
      if (event.key !== 'Escape') return;
      if (open) setOpen(false);
      if (mobile) onCloseMobile();
      requestAnimationFrame(() => {
        if (mobile) document.querySelector('.menu-trigger')?.focus({ preventScroll: true });
        else toggleRef.current?.focus({ preventScroll: true });
      });
    }

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open, mobile, onCloseMobile]);

  useEffect(() => {
    if (!open) return undefined;

    function handlePointerDown(event) {
      if (!stageRef.current?.contains(event.target)) setOpen(false);
    }

    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [open]);

  function choose(item) {
    setOpen(false);
    onNavigate(item.page);
    requestAnimationFrame(() => {
      if (mobile) document.querySelector('.menu-trigger')?.focus({ preventScroll: true });
      else toggleRef.current?.focus({ preventScroll: true });
    });
  }

  return (
    <aside className={`sidebar ${mobile ? 'open' : ''}`} aria-label="Sidebar workspace">
      <div className="brand">
        <div className="brand-mark"><Bot size={23} /></div>
        <div><b>LEO BOT</b><span>CONNECTOR</span></div>
        <button className="icon-button mobile-close" onClick={onCloseMobile} aria-label="Tutup menu">
          <X size={18} />
        </button>
      </div>

      <div className="workspace-chip">
        <div className="workspace-dot">L</div>
        <div><b>Workspace</b><span>Personal account</span></div>
        <ChevronDown size={15} aria-hidden="true" />
      </div>

      <nav className="radial-navigation" aria-label="Navigasi utama">
        <div ref={stageRef} className={`radial-stage ${open ? 'is-open' : ''}`}>
          <div className="radial-orbit" aria-hidden="true" />
          <div id="radial-navigation-items" className="radial-items" aria-hidden={!open}>
            {items.map(({ label, page: destination, Icon }, index) => {
              const current = page === destination;
              return (
                <button
                  key={destination}
                  className={`radial-item ${current ? 'active' : ''}`}
                  type="button"
                  style={{ '--item-index': index }}
                  title={label}
                  aria-label={label}
                  aria-current={current ? 'page' : undefined}
                  tabIndex={open ? 0 : -1}
                  onClick={() => choose({ page: destination })}
                >
                  <Icon size={18} strokeWidth={1.9} aria-hidden="true" />
                  <span className="radial-tooltip" aria-hidden="true">{label}{label === 'My Bots' && <small>{botsCount}</small>}</span>
                  {label === 'My Bots' && <span className="radial-count" aria-hidden="true">{botsCount}</span>}
                </button>
              );
            })}
          </div>
          <button
            ref={toggleRef}
            className="radial-toggle"
            type="button"
            aria-label={open ? 'Tutup navigasi radial' : 'Buka navigasi radial'}
            aria-expanded={open}
            aria-controls="radial-navigation-items"
            onClick={() => setOpen(value => !value)}
          >
            <span className="radial-toggle-icon" aria-hidden="true">
              {open ? <X size={23} strokeWidth={2.2} /> : <Menu size={23} strokeWidth={2.2} />}
            </span>
            <span className="radial-current-label">{items.find(item => item.page === page)?.label}</span>
          </button>
        </div>
      </nav>

      <div className="sidebar-bottom">
        <div className="help-card">
          <div className="help-icon"><CircleHelp size={18} /></div>
          <b>Need a hand?</b>
          <span>Explore our quick setup guide.</span>
          <button onClick={() => window.open('/README.md', '_blank', 'noopener,noreferrer')}>
            Open guide <ArrowRight size={14} />
          </button>
        </div>
        <button className="profile-row" onClick={onProfile} aria-label="Buka pengaturan profil">
          <div className="avatar">{username?.[0]?.toUpperCase() || 'L'}</div>
          <div><b>{username || 'Your profile'}</b><span>Telegram license sign-in</span></div>
          <ChevronDown size={15} aria-hidden="true" />
        </button>
      </div>
    </aside>
  );
}
