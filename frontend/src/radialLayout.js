export const RADIAL_PAGES = [
  'Overview',
  'My bots',
  'Menu Editor',
  'Command Manager',
  'License',
  'Templates',
  'Activity logs',
  'Settings',
];

export function getRadialOffsets(radius, count = RADIAL_PAGES.length, startAngle = -90) {
  return Array.from({ length: count }, (_, index) => {
    const angle = ((startAngle + index * (360 / count)) * Math.PI) / 180;
    return {
      x: Math.cos(angle) * radius,
      y: Math.sin(angle) * radius,
      angle: (startAngle + index * (360 / count) + 360) % 360,
    };
  });
}
