import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';

type Preset = {
  id: string;
  name: string;
  description: string;
  palette: string[];
  mode: 'thermal' | 'mono' | 'duotone' | 'neon' | 'sunset';
};

type Layer = {
  id: number;
  name: string;
  visible: boolean;
  opacity: number;
  blend: GlobalCompositeOperation;
};

type ExportFormat = 'png' | 'jpeg' | 'webp';

const presets: Preset[] = [
  {
    id: 'mono',
    name: 'B/W scan',
    description: 'Alto contraste en blanco y negro con tramado denso.',
    palette: ['#050505', '#f7f2e8'],
    mode: 'mono',
  },
  {
    id: 'thermal',
    name: 'Thermal stage',
    description: 'Mapa de calor amarillo, naranja y violeta como referencia de concierto.',
    palette: ['#10102f', '#352e9a', '#ff6b35', '#ffd736', '#fff7c8'],
    mode: 'thermal',
  },
  {
    id: 'neon',
    name: 'Neon vapor',
    description: 'Sombras azul profundo y luces magenta/cian intensas.',
    palette: ['#07111f', '#243bca', '#00e0ff', '#ff4fd8', '#fff3ff'],
    mode: 'neon',
  },
  {
    id: 'sunset',
    name: 'Amber screen',
    description: 'Tonos cálidos con negros suaves y grano editorial.',
    palette: ['#18100d', '#672e1d', '#d85b2a', '#f4b15d', '#fff0cc'],
    mode: 'sunset',
  },
  {
    id: 'duotone',
    name: 'Ice duotone',
    description: 'Duotono frío para siluetas limpias y lectura gráfica.',
    palette: ['#071013', '#1b4965', '#62b6cb', '#bee9e8'],
    mode: 'duotone',
  },
];

const defaultLayers: Layer[] = [
  { id: 1, name: 'Base bitmap', visible: true, opacity: 1, blend: 'source-over' },
  { id: 2, name: 'Rejilla de pantalla', visible: true, opacity: 0.68, blend: 'multiply' },
  { id: 3, name: 'Bloom / glow', visible: true, opacity: 0.42, blend: 'screen' },
  { id: 4, name: 'Grano fino', visible: true, opacity: 0.22, blend: 'overlay' },
];

const sampleSvg = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 900">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#080911"/><stop offset="1" stop-color="#4d4a45"/></linearGradient>
    <radialGradient id="glow" cx="63%" cy="43%" r="54%"><stop stop-color="#ffffff" stop-opacity=".95"/><stop offset=".35" stop-color="#f6a21d"/><stop offset=".75" stop-color="#30328f" stop-opacity=".72"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>
  </defs>
  <rect width="900" height="900" fill="url(#bg)"/>
  <ellipse cx="585" cy="380" rx="290" ry="360" fill="url(#glow)" opacity=".9"/>
  <path d="M619 84c88 21 149 106 151 194 2 66-33 120-79 159-15 13-20 34-12 52l88 209c13 31-10 66-44 66H315c-31 0-54-30-45-60l65-207c7-22 1-46-16-62-51-48-72-112-58-183 25-124 175-202 358-168z" fill="#ffe47e" opacity=".86"/>
  <path d="M325 466c-77 11-146 40-221 50-44 6-81-14-90-52 61-38 139-38 215-31 52 5 89 7 96 33z" fill="#ff7257" opacity=".75"/>
  <path d="M598 101c97 20 150 94 150 180 0 82-44 151-117 181-37 15-90 6-123-20 64-39 99-89 103-154 3-56-24-109-86-158 21-21 46-34 73-29z" fill="#15142e" opacity=".9"/>
  <text x="318" y="756" font-family="Arial, Helvetica, sans-serif" font-size="44" letter-spacing="8" fill="#fff" opacity=".8">HATTRE</text>
</svg>`)};`;

const clamp = (value: number, min = 0, max = 255) => Math.max(min, Math.min(max, value));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const hexToRgb = (hex: string) => {
  const n = parseInt(hex.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

const mapColor = (value: number, preset: Preset) => {
  const colors = preset.palette.map(hexToRgb);
  const scaled = clamp(value, 0, 1) * (colors.length - 1);
  const idx = Math.min(colors.length - 2, Math.floor(scaled));
  const t = scaled - idx;
  const a = colors[idx];
  const b = colors[idx + 1];
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
};

const App: React.FC = () => {
  const previewRef = useRef<HTMLCanvasElement>(null);
  const sourceImageRef = useRef<HTMLImageElement | null>(null);
  const [selectedPreset, setSelectedPreset] = useState(presets[1]);
  const [intensity, setIntensity] = useState(72);
  const [contrast, setContrast] = useState(58);
  const [cellSize, setCellSize] = useState(5);
  const [glow, setGlow] = useState(32);
  const [noise, setNoise] = useState(18);
  const [layers, setLayers] = useState<Layer[]>(defaultLayers);
  const [exportFormat, setExportFormat] = useState<ExportFormat>('png');
  const [exportScale, setExportScale] = useState(3);
  const [fileName, setFileName] = useState('hattre-export');
  const [sourceName, setSourceName] = useState('Imagen de muestra');

  const visibleLayers = useMemo(() => Object.fromEntries(layers.map(layer => [layer.name, layer])), [layers]);

  const processImage = useCallback((target: HTMLCanvasElement, scale = 1) => {
    const image = sourceImageRef.current;
    if (!image) return;
    const maxSize = 760 * scale;
    const ratio = Math.min(maxSize / image.naturalWidth, maxSize / image.naturalHeight);
    const width = Math.round(image.naturalWidth * ratio);
    const height = Math.round(image.naturalHeight * ratio);
    target.width = width;
    target.height = height;

    const work = document.createElement('canvas');
    work.width = width;
    work.height = height;
    const wctx = work.getContext('2d', { willReadFrequently: true });
    const ctx = target.getContext('2d');
    if (!wctx || !ctx) return;

    wctx.drawImage(image, 0, 0, width, height);
    const imageData = wctx.getImageData(0, 0, width, height);
    const data = imageData.data;
    const contrastFactor = (259 * (contrast * 2.55 + 255)) / (255 * (259 - contrast * 2.55));
    for (let i = 0; i < data.length; i += 4) {
      const lum = (0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]) / 255;
      const adjusted = clamp(contrastFactor * (lum * 255 - 128) + 128 + (intensity - 50) * 2.2) / 255;
      const thresholded = selectedPreset.mode === 'mono' ? (adjusted > 0.52 ? 1 : 0) : adjusted;
      const [r, g, b] = mapColor(thresholded, selectedPreset);
      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = b;
    }
    wctx.putImageData(imageData, 0, 0);

    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = selectedPreset.mode === 'mono' ? '#050505' : '#08080c';
    ctx.fillRect(0, 0, width, height);

    const base = visibleLayers['Base bitmap'];
    if (base?.visible) {
      ctx.globalAlpha = base.opacity;
      ctx.globalCompositeOperation = base.blend;
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(work, 0, 0);
    }

    const glowLayer = visibleLayers['Bloom / glow'];
    if (glowLayer?.visible && glow > 0) {
      ctx.globalAlpha = glowLayer.opacity * (glow / 45);
      ctx.globalCompositeOperation = glowLayer.blend;
      ctx.filter = `blur(${Math.max(4, glow * scale * 0.28)}px) saturate(1.8)`;
      ctx.drawImage(work, 0, 0);
      ctx.filter = 'none';
    }

    const grid = visibleLayers['Rejilla de pantalla'];
    if (grid?.visible) {
      ctx.globalAlpha = grid.opacity;
      ctx.globalCompositeOperation = grid.blend;
      const step = Math.max(2, cellSize * scale);
      ctx.strokeStyle = selectedPreset.mode === 'mono' ? 'rgba(0,0,0,.72)' : 'rgba(8,8,16,.55)';
      ctx.lineWidth = Math.max(1, scale);
      for (let x = 0; x < width; x += step) {
        ctx.beginPath();
        ctx.moveTo(x + 0.5, 0);
        ctx.lineTo(x + 0.5, height);
        ctx.stroke();
      }
      for (let y = 0; y < height; y += step) {
        ctx.beginPath();
        ctx.moveTo(0, y + 0.5);
        ctx.lineTo(width, y + 0.5);
        ctx.stroke();
      }
    }

    const grain = visibleLayers['Grano fino'];
    if (grain?.visible && noise > 0) {
      ctx.globalCompositeOperation = grain.blend;
      ctx.globalAlpha = grain.opacity;
      const grainData = ctx.getImageData(0, 0, width, height);
      for (let i = 0; i < grainData.data.length; i += 4) {
        const n = (Math.random() - 0.5) * noise * 3;
        grainData.data[i] = clamp(grainData.data[i] + n);
        grainData.data[i + 1] = clamp(grainData.data[i + 1] + n);
        grainData.data[i + 2] = clamp(grainData.data[i + 2] + n);
      }
      ctx.putImageData(grainData, 0, 0);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }, [cellSize, contrast, glow, intensity, noise, selectedPreset, visibleLayers]);

  useEffect(() => {
    const image = new Image();
    image.onload = () => {
      sourceImageRef.current = image;
      if (previewRef.current) processImage(previewRef.current, 1);
    };
    image.src = sampleSvg;
    // La imagen de muestra solo se carga al iniciar para no reemplazar archivos importados.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (previewRef.current && sourceImageRef.current) processImage(previewRef.current, 1);
  }, [processImage]);

  const handleUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const image = new Image();
    image.onload = () => {
      sourceImageRef.current = image;
      setSourceName(file.name);
      if (previewRef.current) processImage(previewRef.current, 1);
      URL.revokeObjectURL(image.src);
    };
    image.src = URL.createObjectURL(file);
  };

  const updateLayer = (id: number, patch: Partial<Layer>) => {
    setLayers(current => current.map(layer => (layer.id === id ? { ...layer, ...patch } : layer)));
  };

  const exportImage = () => {
    const canvas = document.createElement('canvas');
    processImage(canvas, exportScale);
    const mime = `image/${exportFormat}`;
    const link = document.createElement('a');
    link.download = `${fileName || 'hattre-export'}.${exportFormat}`;
    link.href = canvas.toDataURL(mime, exportFormat === 'jpeg' ? 0.94 : 1);
    link.click();
  };

  return (
    <main className="min-h-screen bg-[#070707] text-stone-100">
      <div className="mx-auto flex min-h-screen w-full max-w-7xl flex-col gap-4 px-4 py-4 lg:grid lg:grid-cols-[280px_1fr_300px]">
        <aside className="rounded-3xl border border-white/10 bg-white/[0.035] p-4 backdrop-blur">
          <div className="mb-6">
            <p className="text-xs uppercase tracking-[0.5em] text-stone-500">hattre</p>
            <h1 className="mt-2 text-2xl font-semibold tracking-tight">image editor</h1>
            <p className="mt-2 text-sm text-stone-400">Bitmap experimental con rejilla, presets cromáticos y flujo minimalista.</p>
          </div>

          <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-white/20 bg-black/30 p-5 text-center transition hover:border-white/50">
            <span className="text-sm font-medium">Importar imagen</span>
            <span className="mt-1 text-xs text-stone-500">PNG, JPG, WEBP</span>
            <input className="sr-only" type="file" accept="image/*" onChange={handleUpload} />
          </label>
          <p className="mt-3 truncate text-xs text-stone-500">Fuente: {sourceName}</p>

          <section className="mt-6 space-y-3">
            <h2 className="text-xs uppercase tracking-[0.3em] text-stone-500">Presets</h2>
            {presets.map(preset => (
              <button
                key={preset.id}
                onClick={() => setSelectedPreset(preset)}
                className={`w-full rounded-2xl border p-3 text-left transition ${selectedPreset.id === preset.id ? 'border-stone-100 bg-stone-100 text-black' : 'border-white/10 bg-white/[0.03] hover:border-white/30'}`}
              >
                <div className="flex items-center justify-between gap-3">
                  <span className="text-sm font-semibold">{preset.name}</span>
                  <span className="flex gap-1">{preset.palette.slice(0, 5).map(color => <i key={color} className="h-3 w-3 rounded-full" style={{ background: color }} />)}</span>
                </div>
                <p className={`mt-1 text-xs ${selectedPreset.id === preset.id ? 'text-black/60' : 'text-stone-500'}`}>{preset.description}</p>
              </button>
            ))}
          </section>
        </aside>

        <section className="flex min-h-[620px] flex-col rounded-3xl border border-white/10 bg-[#0d0d0d] p-3">
          <div className="mb-3 flex items-center justify-between px-2 py-1">
            <div>
              <p className="text-xs uppercase tracking-[0.35em] text-stone-500">Canvas</p>
              <h2 className="text-lg font-medium">{selectedPreset.name}</h2>
            </div>
            <button onClick={exportImage} className="rounded-full bg-stone-100 px-5 py-2 text-sm font-semibold text-black transition hover:bg-white">Exportar</button>
          </div>
          <div className="grid flex-1 place-items-center overflow-hidden rounded-2xl bg-[radial-gradient(circle_at_center,#1b1b1b,transparent_60%),linear-gradient(45deg,#111_25%,transparent_25%),linear-gradient(-45deg,#111_25%,transparent_25%)] bg-[length:100%_100%,24px_24px,24px_24px] p-4">
            <canvas ref={previewRef} className="max-h-full max-w-full rounded-xl shadow-2xl shadow-black [image-rendering:pixelated]" />
          </div>
        </section>

        <aside className="space-y-4 rounded-3xl border border-white/10 bg-white/[0.035] p-4 backdrop-blur">
          <section>
            <h2 className="mb-3 text-xs uppercase tracking-[0.3em] text-stone-500">Ajustes dinámicos</h2>
            {[
              ['Intensidad', intensity, setIntensity, 0, 100],
              ['Contraste', contrast, setContrast, 0, 100],
              ['Tamaño rejilla', cellSize, setCellSize, 2, 14],
              ['Glow', glow, setGlow, 0, 80],
              ['Grano', noise, setNoise, 0, 60],
            ].map(([label, value, setter, min, max]) => (
              <label key={label as string} className="mb-4 block text-sm">
                <span className="flex justify-between text-stone-300"><span>{label as string}</span><b>{value as number}</b></span>
                <input className="mt-2 w-full accent-stone-100" type="range" min={min as number} max={max as number} value={value as number} onChange={event => (setter as React.Dispatch<React.SetStateAction<number>>)(Number(event.target.value))} />
              </label>
            ))}
          </section>

          <section>
            <h2 className="mb-3 text-xs uppercase tracking-[0.3em] text-stone-500">Capas</h2>
            <div className="space-y-2">
              {layers.map(layer => (
                <div key={layer.id} className="rounded-2xl border border-white/10 bg-black/25 p-3">
                  <label className="flex items-center gap-2 text-sm font-medium">
                    <input type="checkbox" checked={layer.visible} onChange={event => updateLayer(layer.id, { visible: event.target.checked })} />
                    {layer.name}
                  </label>
                  <input className="mt-2 w-full accent-stone-100" type="range" min="0" max="1" step="0.01" value={layer.opacity} onChange={event => updateLayer(layer.id, { opacity: Number(event.target.value) })} />
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-2xl border border-white/10 bg-black/25 p-3">
            <h2 className="mb-3 text-xs uppercase tracking-[0.3em] text-stone-500">Exportación</h2>
            <input value={fileName} onChange={event => setFileName(event.target.value)} className="mb-2 w-full rounded-xl border border-white/10 bg-black px-3 py-2 text-sm" />
            <div className="grid grid-cols-2 gap-2">
              <select value={exportFormat} onChange={event => setExportFormat(event.target.value as ExportFormat)} className="rounded-xl border border-white/10 bg-black px-3 py-2 text-sm">
                <option value="png">PNG</option>
                <option value="jpeg">JPEG</option>
                <option value="webp">WEBP</option>
              </select>
              <select value={exportScale} onChange={event => setExportScale(Number(event.target.value))} className="rounded-xl border border-white/10 bg-black px-3 py-2 text-sm">
                <option value="1">1x</option>
                <option value="2">2x</option>
                <option value="3">3x alta resolución</option>
                <option value="4">4x ultra</option>
              </select>
            </div>
          </section>
        </aside>
      </div>
    </main>
  );
};

export default App;
