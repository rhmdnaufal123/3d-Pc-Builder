/** Reference parts lists used by "Quick Build" (auto-assembly) in Sandbox mode. */
export const PRESET_BUILDS: { id: string; name: string; description: string; parts: string[] }[] = [
  {
    id: 'office',
    name: 'Budget Office',
    description: 'Ryzen 5 5600 and Arc A750 – a budget machine for work and 1080p gaming.',
    parts: ['cooler-master-masterbox-q300l', 'biostar-b550mh', 'amd-ryzen-5-5600', 'amd-wraith-stealth', 'corsair-vengeance-lpx-16gb-ddr4-3200', 'kingston-nv2-1tb', 'asrock-arc-a750-challenger-d-8gb-oc', 'msi-mag-a650bn', 'arctic-p12-pwm-pst', 'arctic-p12-pwm-pst'],
  },
  {
    id: 'mid',
    name: '1440p Gaming',
    description: 'Ryzen 5 7600X and RX 9070 XT in an airflow case.',
    parts: ['lian-li-lancool-216', 'asrock-b650m-pro-rs-wifi', 'amd-ryzen-5-7600x', 'arctic-freezer-36', 'corsair-vengeance-rgb-32gb-ddr5-6000', 'wd-black-sn850x-1tb', 'sapphire-pulse-rx-9070-xt', 'corsair-rm750e-2023'],
  },
  {
    id: 'high',
    name: 'High-end 4K',
    description: 'Ryzen 7 9800X3D, RTX 4090, 360 mm AIO and RGB.',
    parts: ['lian-li-o11-dynamic-evo', 'asus-rog-strix-x870e-e-gaming-wifi', 'amd-ryzen-7-9800x3d', 'lian-li-galahad-ii-trinity-360', 'gskill-trident-z5-neo-rgb-32gb-ddr5-6000', 'samsung-990-pro-2tb', 'nvidia-rtx-4090-fe', 'be-quiet-dark-power-13-1000w', 'lian-li-uni-fan-sl-infinity-120', 'lian-li-uni-fan-sl-infinity-120', 'lian-li-uni-fan-sl-infinity-120'],
  },
  {
    id: 'sff',
    name: 'Small Form Factor',
    description: 'Mini-ITX AM5 build in a compact case with an SFX power supply.',
    parts: ['lian-li-a4-h2o', 'gigabyte-b650i-aorus-ultra', 'amd-ryzen-7-7800x3d', 'nzxt-kraken-240-2023', 'gskill-trident-z5-neo-rgb-32gb-ddr5-6000', 'crucial-p3-plus-1tb', 'nvidia-rtx-5070-fe', 'corsair-sf750-2024', 'arctic-p12-pwm-pst', 'arctic-p12-pwm-pst'],
  },
];
