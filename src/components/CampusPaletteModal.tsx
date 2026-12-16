import React, { useState } from 'react';
import { Building2, Plus, Trees, Trophy, X } from 'lucide-react';
import { CAMPUS_CATALOG, CampusCatalogEntry } from '../types/school';

interface CampusPaletteModalProps {
  open: boolean;
  onClose: () => void;
  onAddItem: (entry: CampusCatalogEntry, customLabel?: string) => void;
}

export function CampusPaletteModal({
  open,
  onClose,
  onAddItem,
}: CampusPaletteModalProps) {
  const [category, setCategory] = useState<'all' | 'bangunan' | 'lapangan' | 'taman'>('all');
  const [customLabel, setCustomLabel] = useState('');

  if (!open) return null;

  const entries =
    category === 'all'
      ? CAMPUS_CATALOG
      : CAMPUS_CATALOG.filter((e) => e.category === category);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1e2230]/55 p-0 sm:p-4 no-print">
      <div className="flex h-[100dvh] sm:h-auto sm:max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-none sm:rounded-xl border-0 sm:border border-[#cfc8b8] bg-[#fffcf5] shadow-xl">
        <div className="flex items-center justify-between gap-3 border-b border-[#e5dfd2] bg-[#f7f3eb] px-4 py-3 sm:px-6 sm:py-4">
          <div className="min-w-0">
            <h2 className="font-display text-base sm:text-xl font-bold text-[#1e2230]">
              Tambah Bangunan, Lapangan, Taman & Pohon
            </h2>
            <p className="text-[11px] sm:text-xs text-[#5c554b]">
              Klik elemen di bawah untuk langsung menaruhnya di halaman sekolah, lalu seret ke posisi yang diinginkan.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup katalog kampus"
            className="inline-flex h-9 w-9 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-lg border border-[#cfc8b8] bg-white text-[#1e2230] hover:bg-[#f4efe4]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[#e5dfd2] bg-white px-4 py-2.5 sm:px-6 sm:py-3">
          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[#f3efe6] p-1">
            {[
              { id: 'all', label: 'Semua' },
              { id: 'bangunan', label: 'Bangunan', icon: Building2 },
              { id: 'lapangan', label: 'Lapangan', icon: Trophy },
              { id: 'taman', label: 'Taman & Pohon', icon: Trees },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() =>
                  setCategory(tab.id as 'all' | 'bangunan' | 'lapangan' | 'taman')
                }
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  category === tab.id
                    ? 'bg-[#1f2433] text-white'
                    : 'text-[#5c554b] hover:text-[#1e2230]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <input
            type="text"
            value={customLabel}
            onChange={(e) => setCustomLabel(e.target.value)}
            placeholder="Label khusus (opsional, mis: Kelas 7)"
            className="w-full sm:w-64 rounded-lg border border-[#cfc8b8] bg-white px-3 py-1.5 text-xs text-[#1e2230]"
          />
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {entries.map((entry) => (
              <button
                key={entry.kind}
                type="button"
                onClick={() => {
                  onAddItem(entry, customLabel.trim() || undefined);
                  setCustomLabel('');
                  onClose();
                }}
                className="group flex flex-col justify-between rounded-xl border border-[#dfd8ca] bg-white p-4 text-left transition-colors hover:border-[#385747] hover:bg-[#f4f9f6]"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-sm font-bold text-[#1e2230]">
                      {entry.label}
                    </span>
                    <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[#eff7f2] text-[#385747] group-hover:bg-[#385747] group-hover:text-white">
                      <Plus className="h-4 w-4" />
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs leading-snug text-[#5c554b]">
                    {entry.description}
                  </p>
                </div>
                <p className="mt-3 font-mono text-[11px] text-[#7a7367]">
                  Ukuran {entry.defaultWidth}m × {entry.defaultDepth}m
                </p>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
