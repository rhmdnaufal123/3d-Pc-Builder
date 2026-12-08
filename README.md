# PC Builder Simulator 3D

Simulasi merakit PC 3D berbasis web (Three.js + WebGL2, React, TypeScript). Satu codebase berjalan di browser Windows, macOS, iPad, iPhone, dan Android, dan bisa dipasang sebagai PWA (offline).

> Semua angka benchmark di game ini adalah **hasil simulasi** dari model performa dan termal berdasarkan spesifikasi publik. Angka-angka itu bukan hasil pengukuran nyata dan diberi label "simulated" di UI.

**Main online:** https://rhmdnaufal123.github.io/3d-Pc-Builder/

## Menjalankan

```bash
npm install
npm run dev        # server pengembangan
npm run build      # build produksi ke dist/
npm run preview    # menyajikan dist/
npm test           # unit test (core simulasi)
```

`dist/` bisa di-host di hosting statis mana pun. Setiap push ke `main` otomatis di-deploy ke GitHub Pages lewat `.github/workflows/pages.yml`. Di ponsel atau tablet, pilih "Add to Home Screen" untuk memasangnya sebagai aplikasi.

## Fitur yang sudah berfungsi

| Area | Isi |
|---|---|
| **Database hardware** | Sekitar 175 produk nyata: CPU, motherboard, RAM, GPU, storage, PSU, cooler, case, kipas, monitor, periferal, dan kartu ekspansi. Spesifikasinya lengkap, termasuk harga, dimensi, dan konsumsi daya. Entri yang angkanya perkiraan ditandai `source: "approximate"`. Hardware tambahan bisa diimpor lewat **Settings → Hardware data** (JSON, divalidasi skema). |
| **Perakitan 3D** | Part ditarik dari inventaris ke PC, lalu menempel (snap) ke slot valid; slot yang tidak valid berwarna merah dan menampilkan alasannya. Alternatifnya, ketuk part lalu ketuk penanda slot. Sekrup diputar satu per satu, ada pasta termal (pea, X, spread, berlebihan), dan side panel bisa dibuka-tutup. Komponen hanya bisa dilepas sesuai urutan dependensinya. |
| **Mode perakitan** | **Manual**: tanpa petunjuk snap, sekrup dan kabel satu per satu. **Assisted**: highlight slot, snap, dan aksi kabel massal. **Auto**: sekrup otomatis plus tombol "Finish build". Sandbox punya **Quick Build** yang merakit 4 preset langkah demi langkah dengan animasi. |
| **Kabel** | 24-pin, EPS, PCIe/12V-2x6, SATA data dan power, kipas, pump, ARGB, front panel, USB, dan audio. Setiap kabel bisa dihubungkan, dirutekan di balik tray, diikat, dan diatur slack-nya. Skor cable management (0–100) dihitung dari semua itu, termasuk penalti kabel PSU non-modular yang tidak terpakai. |
| **Kompatibilitas** | Status Compatible / Warning / Incompatible beserta alasannya. Yang dicek antara lain socket, tipe RAM, form factor, panjang GPU, tinggi cooler, radiator, PSU (kapasitas, transien, konektor 16-pin), port SATA, header kipas, airflow, dan BIOS yang perlu diperbarui. |
| **Power-on / POST / BIOS** | Kalau PC tidak menyala, penyebab nyatanya ditampilkan (24-pin, front panel). LED debug CPU/DRAM/VGA/BOOT bekerja dengan pola beep. BIOS punya XMP/EXPO, power limit, fan profile, dan boot order. Ada BIOS Flashback, instalasi OS dari "USB", dan kegagalan memory training. |
| **Termal & airflow** | Model termal per detik untuk CPU, GPU, dan udara case. Hasilnya meliputi throttling, THERMTRIP, proteksi arus lebih PSU, kebisingan dB(A), kurva kipas, partikel airflow 3D, dan kamera termal. |
| **Benchmark Lab** | CPU, GPU, RAM, SSD, gaming (FPS rata-rata dan 1% low, penggunaan CPU/GPU, VRAM, bottleneck), stress test, dan stabilitas (PASS/FAIL). Tersedia resolusi 1080p, 1440p, dan 4K dengan preset Low sampai Ultra, grafik live, dan riwayat. Game yang dipakai adalah workload fiktif. |
| **RGB** | Mode Static, Rainbow, Breathing, Wave, Gradient, Color cycle, dan Music (mengikuti beat musik dalam game). Warna, kecerahan, kecepatan, dan arah bisa diatur, begitu juga warna dan on/off per zona. Zona hanya menyala jika header ARGB-nya terhubung. |
| **Showcase** | 4 studio, preset kamera, orbit sinematik, depth of field, dan screenshot 1×/2×/3× (unduh atau share). |
| **Mode game** | **Sandbox / Free Build** (semua part gratis). **Career**: pesanan pelanggan, budget, profit, reputasi, rating bintang, stok toko dan diskon harian, upgrade workshop, sewa harian, jual kembali part. **Challenge**: 8 tantangan dengan skor bintang dan daily challenge. |
| **Toko** | Pencarian, filter (kategori, merek, harga, cocok dengan build, stok), sortir, perbandingan hingga 4 item, detail dengan preview 3D yang bisa diputar, keranjang, deals, stok, dan kunci tier per level. |
| **Workshop** | 5 tema: Modern Gaming, Repair Lab, Minimalist, Cyberpunk, dan Luxury (terbuka sesuai level). Warna aksen dan lampu meja bisa diatur; monitor dan periferal di meja mengikuti pilihanmu. |
| **Kamera** | Orbit, free, first-person (WASD/QE), sinematik, serta preset front, side, rear, top, interior, close-up, dan "look at monitor". |
| **Sentuh & layout** | Layout terpisah untuk desktop, tablet, dan ponsel; tablet portrait dan ponsel memakai bottom sheet. Gestur yang didukung: tap, double tap (zoom ke part), long press (menu konteks), drag dari pegangan, pinch, pan dua jari, dan orbit satu jari. Gerakan multi-touch membatalkan tap/long press sehingga gestur tidak bentrok. |
| **Grafis** | Preset Battery Saver, Performance, Balanced, High, Ultra, dan Cinematic; batas FPS 30/45/60/90 (90 hanya jika layar mendukung); resolusi dinamis. Rendering memakai PBR, PMREM environment, ACES, GTAO, bloom, bokeh DOF, dan SMAA/FXAA. Ponsel otomatis memakai preset ringan. Render 3D diperlambat saat halaman layar penuh terbuka. |
| **Audio** | Semua suara disintesis real-time, termasuk dengung kipas posisional (HRTF), pump, beep BIOS, SFX, ambience, dan musik generatif. Mixer punya kanal master, music, SFX, dan ambience. |
| **Simpan** | Penyimpanan lokal otomatis (IndexedDB) dengan slot backup dan checksum, sehingga save yang rusak dipulihkan dari backup. Progres bisa dipindah antar perangkat lewat ekspor dan impor file save. |
| **Progres** | XP, level, 21 achievement, dan statistik. |
| **Ikon** | Ikon garis monokrom buatan sendiri (`src/ui/common/Icon.tsx`) dan logo minimalis. |

## Keterbatasan (jujur)

- **Model 3D dibuat secara prosedural** dari data dimensi dan spesifikasi; tidak ada file GLTF hasil scan produk. Bentuk dan ukurannya mengikuti data, tetapi detail visualnya disederhanakan. Gambar produk di toko berupa render model tersebut, bukan foto.
- **Snapping** memakai slot dan raycasting tanpa physics engine (Rapier tidak dipakai).
- **Render memakai WebGL2.** WebGPU belum dipakai.
- **Paket native** (Electron/Tauri, Capacitor) belum dibuat; distribusinya lewat PWA.
- **Tidak ada cloud save**, sesuai permintaan (hanya data lokal). Pindah perangkat dilakukan dengan ekspor/impor file.
- **Sandbox dan Free Build digabung** menjadi satu mode.
- **Bahasa UI: Inggris.**
- **Angka performa dan suhu adalah estimasi model**, bukan hasil pengukuran. Nama produk adalah milik pemiliknya masing-masing.

## Arsitektur

```
src/
  types/hardware.ts        skema data hardware
  data/catalog/*.json      database produk; catalog.ts = validasi + impor JSON
  core/                    simulasi murni tanpa UI (diuji unit test):
    build.ts               model data build (sumber kebenaran)
    compatibility.ts       aturan kompatibilitas
    assembly.ts            pasang/lepas, sekrup, pasta, kabel, auto-assembly
    cables.ts power.ts thermal.ts performance.ts bios.ts
  game/                    career, challenges, achievements, evaluasi build
  engine/                  Three.js: Engine, model prosedural, lingkungan, kamera, efek, preview toko
  audio/audio.ts           Web Audio sintetis
  state/store.ts           state game (zustand) + aksi
  state/sim.ts             state machine power/POST/BIOS/OS, loop termal, benchmark, persistence
  save/local.ts            IndexedDB + backup + checksum, ekspor/impor
  ui/                      layar & panel React (responsif)
```
