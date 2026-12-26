import { useState } from 'react';
import type { AppView } from '../types';
import { FeedbackModal } from './FeedbackModal';

interface FooterProps {
  onNavigate: (view: AppView) => void;
}

export function Footer({ onNavigate }: FooterProps) {
  const [feedbackOpen, setFeedbackOpen] = useState(false);

  return (
    <>
      <footer className="border-t border-[#E5E7EB] bg-white mt-16 no-print">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div>
            <span className="font-display text-lg font-bold text-[#111827]">
              RéviBac
            </span>
            <p className="mt-1 text-sm text-[#6B7280]">
              Tes révisions du baccalauréat, sauvegardées directement dans ton navigateur.
            </p>
          </div>
          <nav
            aria-label="Liens de pied de page"
            className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-[#4B5563]"
          >
            <button
              type="button"
              onClick={() => onNavigate('generator')}
              className="hover:text-[#111827] transition-colors cursor-pointer"
            >
              Créer une fiche
            </button>
            <button
              type="button"
              onClick={() => onNavigate('library')}
              className="hover:text-[#111827] transition-colors cursor-pointer"
            >
              Mes fiches
            </button>
            <button
              type="button"
              onClick={() => onNavigate('planner')}
              className="hover:text-[#111827] transition-colors cursor-pointer"
            >
              Planning
            </button>
            <button
              type="button"
              onClick={() => onNavigate('dashboard')}
              className="hover:text-[#111827] transition-colors cursor-pointer"
            >
              Tableau de bord
            </button>
            <button
              type="button"
              onClick={() => setFeedbackOpen(true)}
              className="text-[#6B7280] hover:text-[#1D4ED8] underline underline-offset-4 transition-colors cursor-pointer"
            >
              Donner mon avis
            </button>
          </nav>
        </div>
      </footer>

      <FeedbackModal
        isOpen={feedbackOpen}
        onClose={() => setFeedbackOpen(false)}
      />
    </>
  );
}
