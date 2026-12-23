import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Download, HardDrive, Upload, X } from 'lucide-react';

interface Props {
  onClose: () => void;
}

const PREFIX = 'fa_tracker_';

export function BackupModal({ onClose }: Props) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const handleExport = () => {
    try {
      const data: Record<string, string> = {};
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith(PREFIX)) {
          const val = localStorage.getItem(k);
          if (val !== null) data[k] = val;
        }
      }
      const payload = {
        app: 'fantasy-allsvenskan-tracker',
        exportedAt: new Date().toISOString(),
        keysCount: Object.keys(data).length,
        data,
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `fantasy-allsvenskan-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setStatus({
        ok: true,
        text: `Backup sparad (${payload.keysCount} lokala inställningar/listor).`,
      });
    } catch {
      setStatus({ ok: false, text: 'Kunde inte exportera backup.' });
    }
  };

  const handleImportFile = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as { app?: string; data?: Record<string, unknown> };
      if (!parsed || parsed.app !== 'fantasy-allsvenskan-tracker' || !parsed.data || typeof parsed.data !== 'object') {
        setStatus({ ok: false, text: 'Ogiltig backup-fil. Välj en fil exporterad från denna app.' });
        return;
      }
      let restored = 0;
      for (const [k, v] of Object.entries(parsed.data)) {
        if (k.startsWith(PREFIX) && typeof v === 'string') {
          localStorage.setItem(k, v);
          restored++;
        }
      }
      setStatus({
        ok: true,
        text: `Återställde ${restored} poster! Laddar om appen...`,
      });
      setTimeout(() => window.location.reload(), 900);
    } catch {
      setStatus({ ok: false, text: 'Kunde inte läsa JSON-filen.' });
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 backdrop-blur-sm p-3"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Backup och inställningar"
    >
      <div
        className="w-full max-w-md rounded-2xl border border-[#244075] bg-[#0a1730] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#1b325c] px-4 py-3">
          <div className="flex items-center gap-2 text-sm font-extrabold text-white">
            <HardDrive className="h-4 w-4 text-amber-400" />
            <span>Backup &amp; Flytta till ny mobil</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Stäng"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-[#132952] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-4 space-y-4 text-xs">
          <p className="text-slate-300">
            Spara alla dina lokala data (trupp, bevakningslista, spelartaggar, anteckningar,
            Frikort-utkast, transfer-planer och Milstolpar-minnen) till en fil för att enkelt flytta
            till en ny mobil eller webbläsare.
          </p>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={handleExport}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-amber-400 px-3 py-2.5 font-extrabold text-slate-950 hover:bg-amber-300 transition-colors"
            >
              <Download className="h-4 w-4" />
              <span>Exportera .json</span>
            </button>
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#244075] bg-[#0e1f40] px-3 py-2.5 font-bold text-white hover:border-amber-400/50 transition-colors"
            >
              <Upload className="h-4 w-4 text-amber-400" />
              <span>Importera .json</span>
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleImportFile(file);
              }}
            />
          </div>

          {status && (
            <div
              className={`flex items-center gap-2 rounded-xl border px-3 py-2 font-semibold ${
                status.ok
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200'
                  : 'border-rose-500/40 bg-rose-500/15 text-rose-200'
              }`}
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{status.text}</span>
            </div>
          )}

          {/* Season 2027 checklist */}
          <div className="rounded-xl border border-[#1b325c] bg-[#060f21]/80 p-3 space-y-1.5">
            <div className="font-bold text-amber-300">Inför Säsong 2027 (Nytt Lag-ID)</div>
            <ol className="list-decimal pl-4 space-y-1 text-[11px] text-slate-300">
              <li>Skapa ditt nya lag i Fantasy Allsvenskan 2027 och kopiera ditt nya Lag-ID.</li>
              <li>
                Uppdatera <code className="text-amber-200">MANAGER_ID</code> i{' '}
                <code className="text-slate-200">.github/workflows/update-data.yml</code>.
              </li>
              <li>
                Din kompletta 2026-säsong (alla 30 omgångar &amp; Säsongssummering) ligger kvar
                permanent under <strong>Milstolpar</strong>.
              </li>
            </ol>
          </div>
        </div>
      </div>
    </div>
  );
}
