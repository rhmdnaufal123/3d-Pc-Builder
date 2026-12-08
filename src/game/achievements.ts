export interface Achievement {
  id: string;
  title: string;
  description: string;
  xp: number;
  icon: string;
}

export const ACHIEVEMENTS: Achievement[] = [
  { id: 'first-install', title: 'Hands On', description: 'Install your first component.', xp: 20, icon: '🔧' },
  { id: 'first-post', title: 'It Lives!', description: 'Power on a PC and pass POST.', xp: 60, icon: '⚡' },
  { id: 'first-boot', title: 'Hello, World', description: 'Boot into an operating system.', xp: 80, icon: '💻' },
  { id: 'paste-pro', title: 'Paste Pro', description: 'Apply thermal paste with the pea or X method.', xp: 20, icon: '🧴' },
  { id: 'cable-master', title: 'Cable Master', description: 'Reach a cable management score of 90+.', xp: 120, icon: '🪢' },
  { id: 'cool-runner', title: 'Cool Runner', description: 'Keep the CPU under 70 °C during a full stress test.', xp: 100, icon: '❄️' },
  { id: 'meltdown', title: 'Meltdown', description: 'Experience a thermal shutdown. Oops.', xp: 30, icon: '🔥' },
  { id: 'brownout', title: 'Brownout', description: 'Trip the PSU over-current protection.', xp: 30, icon: '🔌' },
  { id: 'flash', title: 'Flash Master', description: 'Update a board BIOS with BIOS Flashback.', xp: 50, icon: '💾' },
  { id: 'benchmarker', title: 'Benchmarker', description: 'Complete a gaming benchmark run.', xp: 50, icon: '📊' },
  { id: 'fps-4k60', title: '4K60', description: 'Average 60+ FPS at 4K Ultra in any benchmark.', xp: 150, icon: '🖥️' },
  { id: 'whisper', title: 'Whisper', description: 'Run a gaming load under 30 dB(A).', xp: 100, icon: '🤫' },
  { id: 'photographer', title: 'Photographer', description: 'Capture a showcase screenshot.', xp: 40, icon: '📸' },
  { id: 'rgb-artist', title: 'RGB Artist', description: 'Use 5 different RGB modes.', xp: 40, icon: '🌈' },
  { id: 'first-order', title: 'Open for Business', description: 'Deliver your first customer order.', xp: 100, icon: '📦' },
  { id: 'five-star', title: 'Five Stars', description: 'Get a 5-star customer rating.', xp: 150, icon: '⭐' },
  { id: 'ten-orders', title: 'Busy Workshop', description: 'Deliver 10 customer orders.', xp: 300, icon: '🏪' },
  { id: 'reputation-80', title: 'Trusted Builder', description: 'Reach 80 reputation.', xp: 400, icon: '🏆' },
  { id: 'big-build', title: 'No Budget', description: 'Assemble a PC worth more than $5,000.', xp: 80, icon: '💎' },
  { id: 'challenge-3star', title: 'Perfectionist', description: 'Earn 3 stars in a challenge.', xp: 200, icon: '🥇' },
  { id: 'importer', title: 'Data Wrangler', description: 'Import hardware from a JSON file.', xp: 40, icon: '📥' },
];
